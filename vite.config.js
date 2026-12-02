import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'lab-apps-route-rewrite',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const cleanUrl = req.url.split('?')[0];
          if (cleanUrl === '/qucontext' || cleanUrl === '/qucontext/') {
            req.url = '/qucontext/index.html';
          } else if (cleanUrl === '/tauism' || cleanUrl === '/tauism/') {
            req.url = '/tauism/index.html';
          } else if (cleanUrl === '/criticality' || cleanUrl === '/criticality/') {
            req.url = '/criticality/index.html';
          } else if (cleanUrl === '/criticality/docs') {
            res.writeHead(302, { Location: '/criticality/docs/' });
            res.end();
            return;
          } else if (cleanUrl === '/criticality/docs/') {
            req.url = '/criticality/docs/index.html';
          } else if (cleanUrl === '/kalalimbo') {
            res.writeHead(302, { Location: '/kalalimbo/' });
            res.end();
            return;
          } else if (cleanUrl === '/kalalimbo/') {
            req.url = '/kalalimbo/index.html';
          }
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const cleanUrl = req.url.split('?')[0];
          if (cleanUrl === '/qucontext' || cleanUrl === '/qucontext/') {
            req.url = '/qucontext/index.html';
          } else if (cleanUrl === '/tauism' || cleanUrl === '/tauism/') {
            req.url = '/tauism/index.html';
          } else if (cleanUrl === '/criticality' || cleanUrl === '/criticality/') {
            req.url = '/criticality/index.html';
          } else if (cleanUrl === '/criticality/docs') {
            res.writeHead(302, { Location: '/criticality/docs/' });
            res.end();
            return;
          } else if (cleanUrl === '/criticality/docs/') {
            req.url = '/criticality/docs/index.html';
          } else if (cleanUrl === '/kalalimbo') {
            res.writeHead(302, { Location: '/kalalimbo/' });
            res.end();
            return;
          } else if (cleanUrl === '/kalalimbo/') {
            req.url = '/kalalimbo/index.html';
          }
          next();
        });
      }
    }
  ]
});
