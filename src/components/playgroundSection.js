// --- Pillar 04: Simulation Playground ---
// Manages the interactive computational physics laboratory and sandboxed iframes.

export const SIMULATION_EXPERIMENTS = [
    {
        id: 'qucontext',
        title: 'qucontext: Quantum Contextuality Lab',
        category: 'QUANTUM & QFT',
        subtitle: 'Boundary between classical physics, quantum mechanics, and PR boxes',
        desc: 'Interactive laboratory for quantum contextuality, KCBS pentagrams, Tsirelson bounds, Pitowsky correlation polytopes, and physical theory hierarchies.',
        file: '/qucontext',
        tag: 'KCBS // TSIRELSON // POLYTOPES'
    },
    {
        id: 'qft-propagator',
        title: 'QFT Propagator',
        category: 'QUANTUM & QFT',
        desc: 'Feynman path formulation of relativistic quantum field propagators with complex phase evolution.',
        file: '/vfs/visuals/Path Integral/qft propagator.html',
        tag: 'PROPAGATOR // S-MATRIX'
    },
    {
        id: 'wick-theorem',
        title: "Wick's Contraction Theorem",
        category: 'QUANTUM & QFT',
        desc: 'Time-ordered operator contractions and Gaussian functional integrals visualized on a dynamic spacetime lattice.',
        file: '/vfs/visuals/Path Integral/1. wick theorem.html',
        tag: 'PATH INTEGRAL // WICK'
    },
    {
        id: 'feynman-paths',
        title: 'Feynman Path Lattice',
        category: 'QUANTUM & QFT',
        desc: 'Interference of infinite quantum trajectories converging to classical geodesics via stationary phase.',
        file: '/vfs/visuals/Path Integral/6. feynmann paths.html',
        tag: 'QUANTUM PATHS // LEAST ACTION'
    },
    {
        id: 'bhabha-scatter',
        title: 'Bhabha & Møller Scattering',
        category: 'QUANTUM & QFT',
        desc: 'Tree-level QED cross sections showing s-channel annihilation and t-channel exchange diagrams.',
        file: '/vfs/visuals/Path Integral/2. bhabha scater.html',
        tag: 'QED // CROSS SECTION'
    },
    {
        id: 'criticality',
        title: 'Criticality: Statistical Mechanics & RG Lab',
        category: 'STAT MECH & RG',
        subtitle: 'Multi-lattice Monte Carlo, cluster percolation & renormalization group',
        desc: 'Full-screen statistical mechanics laboratory powered by IsingPhaseSim.jl presets and dual Web Workers—featuring 7 Monte Carlo algorithms, 4 lattice geometries, S(q) FFT correlations, FSS collapse, and Docs reader.',
        file: '/criticality/',
        tag: 'MONTE CARLO // FSS // RENORMALIZATION',
        openInNewTab: true
    },
    {
        id: 'tauism',
        title: 'Tauism: Fiber Bundle Manifold Lab',
        category: 'TOPOLOGY',
        subtitle: 'Frenet-Serret parametric surface generator & topological twist evaluation',
        desc: 'Interactive 3D manifold laboratory exploring fiber bundle embeddings in R³ via master parametric equations, SO(2) twist actions, Möbius strips, and Klein bottle immersions.',
        file: '/tauism',
        tag: 'FIBER BUNDLE // SO(2) // MANIFOLDS'
    },
    {
        id: 'mobius-traverse',
        title: 'Möbius Geodesic Traverse',
        category: 'TOPOLOGY',
        desc: 'Non-orientable manifold coordinate flow with twist identification and intrinsic metric tensor curvature.',
        file: '/vfs/visuals/Spin Topology/mobius topology traverese.html',
        tag: 'TOPOLOGY // CHIRALITY'
    },
    {
        id: 'torus-traverse',
        title: 'Torus Surface Metric',
        category: 'TOPOLOGY',
        desc: 'Periodic Clifford torus projection with toroidal & poloidal magnetic winding numbers.',
        file: '/vfs/visuals/Spin Topology/torus topology traverese.html',
        tag: 'TOPOLOGY // TOROID'
    },
    {
        id: 'anyons-topology',
        title: 'Fractional Anyon Braid Statistics',
        category: 'TOPOLOGY',
        desc: '2+1D topological braiding phases intermediate between bosons and fermions with Berry phase accumulation.',
        file: '/vfs/visuals/Anyons/anyons topology.html',
        tag: 'BRAID GROUP // FRACTIONAL'
    },
    {
        id: 'background-strings',
        title: '3D Cosserat String Dynamics',
        category: 'TOPOLOGY',
        desc: 'Continuous elastic Cosserat rod filaments vibrating in turbulent background hydrodynamic flows.',
        file: '/vfs/visuals/Spin Topology/background strings 3d.html',
        tag: 'STRINGS // COSSERAT'
    },
    {
        id: 'riemann-conformal',
        title: 'Riemann Sphere Stereographic Projection',
        category: 'COMPLEX ANALYSIS',
        desc: 'Conformal mapping from the complex plane C onto S2 preserving local orthogonality.',
        file: '/vfs/visuals/Singularity/reimann sphere conformal.html',
        tag: 'CONFORMAL // RIEMANN S2'
    },
    {
        id: 'analytic-continuation',
        title: 'Analytic Continuation Singularities',
        category: 'COMPLEX ANALYSIS',
        desc: 'Branch cuts, poles, and monodromy around essential singularities across overlapping Riemann surfaces.',
        file: '/vfs/visuals/Singularity/analytic continuation conformal.html',
        tag: 'MONODROMY // BRANCH CUT'
    },
    {
        id: 'homotopy-singularity',
        title: 'Topological Homotopy & Singularity',
        category: 'COMPLEX ANALYSIS',
        desc: 'Continuous homotopy deformation of closed loops enclosing isolated topological defects.',
        file: '/vfs/visuals/Singularity/homotopy and singularity.html',
        tag: 'FUNDAMENTAL GROUP // PI_1'
    },
    {
        id: 'zeta-flow',
        title: 'Riemann Zeta Flow & Critical Line',
        category: 'FLOW & HARMONICS',
        desc: 'Gradient vector field of zeta(s) near non-trivial zeros on the critical strip Re(s) = 1/2.',
        file: '/vfs/visuals/Zeta/zeta fourier and flow.html',
        tag: 'ANALYTIC NUMBER THEORY'
    },
    {
        id: 'fourier-harmonics',
        title: 'Epicyclic Fourier Decomposition',
        category: 'FLOW & HARMONICS',
        desc: 'Harmonic decomposition of parametric geometric curves into rotating complex orbital phasors.',
        file: '/vfs/visuals/fourier.html',
        tag: 'FOURIER SERIES // PHASORS'
    },
    {
        id: 'wavelet-cnn',
        title: 'Wavelet Transform on Toroidal Manifold',
        category: 'FLOW & HARMONICS',
        desc: 'Continuous Morlet wavelet spatial decomposition applied directly across curved Riemannian coordinates.',
        file: '/vfs/visuals/wavelet cnn torus.html',
        tag: 'WAVELET // RIEMANNIAN'
    },
    {
        id: 'kalalimbo',
        title: 'KalaLimbo: Kalimba Tabs & Practice Studio',
        category: 'AUDIO & DSP',
        subtitle: 'Client-side MIDI & mono-audio pitch transcription for 21- and 17-tine kalimbas',
        desc: '100% local kalimba studio converting MIDI and monophonic audio via a YIN Web Worker into playable 21- & 17-tine tabs—with a falling-note highway, virtual tines, keyboard bindings, and real-time microphone practice.',
        file: '/kalalimbo/',
        tag: 'WEB AUDIO // YIN DSP // MIDI',
        openInNewTab: true
    }
];

let activeCategory = 'ALL';
let isPlaygroundInitialized = false;

export function initPlayground() {
    renderPlaygroundGrid();
    if (!isPlaygroundInitialized) {
        setupPlaygroundListeners();
        isPlaygroundInitialized = true;
    }
}

function renderPlaygroundGrid() {
    const gridEl = document.getElementById('playground-bento-grid');
    if (!gridEl) return;

    gridEl.scrollTop = 0;

    const filtered = activeCategory === 'ALL' 
        ? SIMULATION_EXPERIMENTS 
        : SIMULATION_EXPERIMENTS.filter(exp => exp.category === activeCategory);

    gridEl.innerHTML = filtered.map((exp, idx) => `
        <div class="playground-card" data-sim-id="${exp.id}" data-sim-file="${exp.file}" data-open-newtab="${exp.openInNewTab ? 'true' : 'false'}">
            <div class="playground-card-meta">
                <span class="playground-card-tag">${exp.tag}</span>
                <span class="playground-card-idx">EXP-${String(idx + 1).padStart(2, '0')}</span>
            </div>
            <h3 class="playground-card-title">${exp.title}</h3>
            ${exp.subtitle ? `<div class="playground-card-subtitle">${exp.subtitle}</div>` : ''}
            <p class="playground-card-desc">${exp.desc}</p>
            <div class="playground-card-footer">
                <span class="playground-category-pill">${exp.category}</span>
                <div class="playground-card-actions">
                    ${exp.openInNewTab ? `
                    <button class="playground-launch-btn" data-file="${exp.file}" data-title="${exp.title}" data-open-newtab="true" aria-label="Open ${exp.title} in full-screen tab">
                        <span>OPEN FULL LAB</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                    </button>
                    ` : `
                    <button class="playground-open-tab-btn" data-file="${exp.file}" data-title="${exp.title}" title="Open in new tab" aria-label="Open ${exp.title} in new tab">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                        <span>NEW TAB</span>
                    </button>
                    <button class="playground-launch-btn" data-file="${exp.file}" data-title="${exp.title}" aria-label="Launch ${exp.title}">
                        <span>RUN EXPERIMENT</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                    </button>
                    `}
                </div>
            </div>
        </div>
    `).join('');

    // Trigger MathJax typeset on formulas if present
    if (window.MathJax && window.MathJax.typesetPromise) {
        window.MathJax.typesetPromise([gridEl]).catch(() => {});
    }

    // Attach click listeners to cards and launch buttons
    gridEl.querySelectorAll('.playground-card').forEach(card => {
        card.addEventListener('click', (e) => {
            // Prevent opening modal if new tab button was clicked
            if (e.target.closest('.playground-open-tab-btn')) return;
            const file = card.dataset.simFile;
            if (card.dataset.openNewtab === 'true') {
                if (file) {
                    window.open(file, '_blank', 'noopener');
                }
                return;
            }
            const title = card.querySelector('.playground-card-title')?.textContent || 'Simulation';
            openSimulationModal(file, title);
        });
    });

    // Attach click listeners to new tab buttons
    gridEl.querySelectorAll('.playground-open-tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const file = btn.dataset.file;
            if (file) {
                window.open(file, '_blank');
            }
        });
    });
}

let activeSimUrl = '';

function setupPlaygroundListeners() {
    // Filter buttons
    const filterBtns = document.querySelectorAll('.playground-filter-btn');
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeCategory = btn.dataset.category || 'ALL';
            renderPlaygroundGrid();
        });
    });

    // Modal New Tab button
    const newTabBtn = document.getElementById('playground-modal-newtab');
    if (newTabBtn) {
        newTabBtn.addEventListener('click', () => {
            if (activeSimUrl && activeSimUrl !== 'about:blank') {
                window.open(activeSimUrl, '_blank');
            }
        });
    }

    // Modal Close
    const closeBtn = document.getElementById('playground-modal-close');
    const modal = document.getElementById('playground-modal');
    if (closeBtn && modal) {
        closeBtn.addEventListener('click', closeSimulationModal);
    }

    // Fullscreen Toggle
    const fsBtn = document.getElementById('playground-modal-fullscreen');
    if (fsBtn && modal) {
        fsBtn.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                modal.requestFullscreen?.().catch(() => {});
            } else {
                document.exitFullscreen?.().catch(() => {});
            }
        });
    }

    // Reload Button
    const reloadBtn = document.getElementById('playground-modal-reload');
    if (reloadBtn) {
        reloadBtn.addEventListener('click', () => {
            const iframe = document.getElementById('playground-iframe');
            if (iframe && iframe.src) {
                iframe.src = iframe.src;
            }
        });
    }

    // ESC key closes modal
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeSimulationModal();
        }
    });
}

export function openSimulationModal(fileUrl, title) {
    const modal = document.getElementById('playground-modal');
    const iframe = document.getElementById('playground-iframe');
    const titleEl = document.getElementById('playground-modal-title');
    if (!modal || !iframe) return;

    activeSimUrl = fileUrl;
    if (titleEl) titleEl.textContent = title;
    iframe.src = fileUrl;
    modal.classList.add('active');

    // Live Dock Integration: sync dock telemetry with active simulation
    const sectorEl = document.getElementById('dock-active-sector-id');
    if (sectorEl) {
        sectorEl.textContent = `04 PLAYGROUND // SIM: ${title.toUpperCase()}`;
    }
}

export function closeSimulationModal() {
    const modal = document.getElementById('playground-modal');
    const iframe = document.getElementById('playground-iframe');
    if (!modal) return;

    activeSimUrl = '';
    modal.classList.remove('active');
    if (iframe) iframe.src = 'about:blank';

    // Revert dock telemetry
    const sectorEl = document.getElementById('dock-active-sector-id');
    if (sectorEl) {
        sectorEl.textContent = '04 PLAYGROUND';
    }
}
