// PM2 process for oss.abhitcare.cloud (API on 127.0.0.1:3010). Start: pm2 start /var/www/oss.abhitcare.cloud/server/pm2.config.cjs
// Runs as the system user "oss" (no login shell). Settings come from /var/www/oss.abhitcare.cloud/.env, which the
// app reads through the app/.env link (dotenv).
module.exports = {
  apps: [
    {
      name: "oss-api",
      cwd: "/var/www/oss.abhitcare.cloud/app",
      script: "dist-server/server/index.js",
      uid: "oss",
      gid: "oss",
      env: { HOME: "/var/www/oss.abhitcare.cloud", USER: "oss", NODE_ENV: "production" },
    },
  ],
};
