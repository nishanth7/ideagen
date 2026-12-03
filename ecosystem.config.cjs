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
    // Micro-SaaS factory. deploy.sh starts these only when FACTORY_DOMAIN is set in backend/.env;
    // exit code 0 means "factory disabled" and is not restarted.
    {
      name: 'factory-public',
      cwd: './backend',
      script: 'public-server.js',
      interpreter: 'node',
      env: {
        NODE_ENV: 'production',
      },
      autorestart: true,
      stop_exit_codes: [0],
      max_restarts: 10,
      restart_delay: 3000,
    },
    {
      name: 'factory-worker',
      cwd: './backend',
      script: 'worker.js',
      interpreter: 'node',
      env: {
        NODE_ENV: 'production',
      },
      autorestart: true,
      stop_exit_codes: [0],
      kill_timeout: 30000,
      max_restarts: 10,
      restart_delay: 5000,
    },
  ],
};
