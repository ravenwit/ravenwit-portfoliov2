import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App, KALIMBA_LAYOUT_STORAGE_KEY } from '../../src/App';
import { sharedAudioEngine } from '../../src/audio/synth';
import { deleteAllLocalData } from '../../src/storage/db';

describe('UI integration flows & accessibility behaviors (21-key default & 17-key support)', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await deleteAllLocalData();
    vi.restoreAllMocks();
    vi.spyOn(sharedAudioEngine, 'playImmediateTine').mockResolvedValue();
    vi.spyOn(sharedAudioEngine, 'ensureRunningContext').mockResolvedValue({
      currentTime: 0,
      state: 'running',
    } as unknown as AudioContext);
  });

  it('defaults to 21-key C major on first launch, renders 21 focusable tines with center F3 (4.), triggers F3 & C4 via keyboard, and isolates inputs', () => {
    render(<App />);

    expect(screen.getByText(/never uploaded/i)).toBeInTheDocument();
    expect(window.localStorage.getItem(KALIMBA_LAYOUT_STORAGE_KEY)).toBe('21-c-major');

    fireEvent.click(screen.getByTestId('open-demo-btn'));

    // Lesson renders 21 physical tine buttons with accessible labels
    const tinesGroup = screen.getByRole('group', { name: /playable kalimba tines/i });
    const tineButtons = within(tinesGroup).getAllByRole('button');
    expect(tineButtons).toHaveLength(21);

    // Physical indices 8, 9, 10 (center), 11, 12 match B3(7.), G3(5.), F3(4.), A3(6.), C4(1)
    expect(tineButtons[8]).toHaveAccessibleName(/B3, tab 7., left tine 2, key V/i);
    expect(tineButtons[9]).toHaveAccessibleName(/G3, tab 5., left tine 1, key X/i);
    expect(tineButtons[10]).toHaveAccessibleName(/F3, tab 4., center tine, key Z/i);
    expect(tineButtons[11]).toHaveAccessibleName(/A3, tab 6., right tine 1, key C/i);
    expect(tineButtons[12]).toHaveAccessibleName(/C4, tab 1, right tine 2, key 1/i);

    // Pressing KeyZ triggers F3 (MIDI 53) and Digit1 still triggers C4 (MIDI 60)
    fireEvent.keyDown(window, { code: 'KeyZ' });
    expect(sharedAudioEngine.playImmediateTine).toHaveBeenCalledWith(53, 0.85);
    fireEvent.keyDown(window, { code: 'Digit1' });
    expect(sharedAudioEngine.playImmediateTine).toHaveBeenCalledWith(60, 0.85);

    // Focusing an editable input suppresses virtual-instrument keystrokes
    const titleInput = screen.getByTestId('lesson-title-input');
    titleInput.focus();
    fireEvent.keyDown(titleInput, { code: 'KeyZ' });
    expect(sharedAudioEngine.playImmediateTine).toHaveBeenCalledTimes(2);

    // Modifier shortcuts (e.g. Cmd+Z / Ctrl+Z) are ignored
    titleInput.blur();
    fireEvent.keyDown(window, { code: 'KeyZ', metaKey: true });
    expect(sharedAudioEngine.playImmediateTine).toHaveBeenCalledTimes(2);
  });

  it('persists user layout choice (17-Key vs 21-Key) across remounts and renders 17 tines with center C4 when 17-Key is selected', () => {
    const { unmount } = render(<App />);

    fireEvent.click(screen.getByTestId('hero-layout-17'));
    expect(window.localStorage.getItem(KALIMBA_LAYOUT_STORAGE_KEY)).toBe('17-c-major');

    unmount();

    // Fresh mount remembers '17-c-major' from localStorage
    render(<App />);
    expect(screen.getByTestId('hero-layout-17')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('open-demo-btn'));
    const tinesGroup = screen.getByRole('group', { name: /playable kalimba tines/i });
    const tineButtons = within(tinesGroup).getAllByRole('button');
    expect(tineButtons).toHaveLength(17);
    expect(tineButtons[8]).toHaveAccessibleName(/C4, tab 1, center tine/i);
  });

  it('prompts before reconverting edited tabs (both conversion options and studio layout switch) and respects cancel vs confirm', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('open-demo-btn'));

    // Switch to Editor mode and add a manual note
    fireEvent.click(screen.getByTestId('mode-editor-btn'));
    fireEvent.click(screen.getByTestId('add-manual-note-btn'));

    // Undo count is now 1
    expect(screen.getByTestId('editor-undo-btn')).toHaveTextContent('Undo (1)');

    // Changing conversion option (nearest approximation checkbox) opens reconversion confirmation dialog
    const approxCheckbox = screen.getByLabelText(/Nearest-note approximation/i);
    fireEvent.click(approxCheckbox);

    const dialog = screen.getByTestId('reconvert-confirm-dialog');
    expect(dialog).toBeInTheDocument();

    // Cancel leaves edits and undo stack intact
    fireEvent.click(screen.getByTestId('cancel-reconvert-btn'));
    expect(screen.queryByTestId('reconvert-confirm-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('editor-undo-btn')).toHaveTextContent('Undo (1)');

    // Switching layout in studio topbar while edited also prompts confirmation
    fireEvent.click(screen.getByTestId('studio-layout-17'));
    expect(screen.getByTestId('topbar-layout-confirm-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-topbar-layout-btn'));

    expect(screen.getByTestId('editor-undo-btn')).toHaveTextContent('Undo (0)');
    expect(window.localStorage.getItem(KALIMBA_LAYOUT_STORAGE_KEY)).toBe('17-c-major');
    const tinesGroup = screen.getByRole('group', { name: /playable kalimba tines/i });
    expect(within(tinesGroup).getAllByRole('button')).toHaveLength(17);
  });
});
