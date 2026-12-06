const env=require('./src/config/env'); module.exports={schema:'./src/db/schema.js',out:'./drizzle',dialect:'postgresql',dbCredentials:{url:env.DATABASE_URL,ssl:env.databaseSsl}};
