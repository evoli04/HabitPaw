module.exports = {
  apps: [
    {
      name: 'habitpaw-backend',
      cwd: '/home/ubuntu/HabitPaw/backend',
      script: 'dist/main.js',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_memory_restart: '300M',
      node_args: '--max-old-space-size=256',
      time: true,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
