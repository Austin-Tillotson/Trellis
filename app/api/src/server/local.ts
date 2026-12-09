// Local development entry point: `npm run dev -w app/api` runs this with `tsx watch`.
import '../load-env'; // must stay first: fills process.env from .env before config is read
import { config } from '../config';
import { createApolloServer } from '../graphql/server';
import { createApp } from './app';

if (!config.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env at the repo root.');
}

const apollo = createApolloServer();
await apollo.start();

createApp(apollo).listen(config.API_PORT, () => {
  console.log(
    `API ready at http://localhost:${config.API_PORT}/api/graphql (version ${config.APP_VERSION}, AUTH_MODE=${config.AUTH_MODE})`,
  );
});
