module.exports = {
  apps: [
    {
      name: 'painpoint-backend',
      cwd: './backend',
      script: 'server.js',
      interpreter: 'node',
      env: {
        NODE_ENV: 'production',
      },
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
    },
    {
      name: 'painpoint-frontend',
      cwd: './frontend',
      script: 'npm',
      args: 'start',
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
    },
  ],
};
