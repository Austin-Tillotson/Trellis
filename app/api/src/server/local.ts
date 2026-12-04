// Local development entry point: `npm run dev -w app/api` runs this with `tsx watch`.
import { config } from '../config';
import { createApolloServer } from '../graphql/server';
import { createApp } from './app';

const apollo = createApolloServer();
await apollo.start();

createApp(apollo).listen(config.API_PORT, () => {
  console.log(
    `API ready at http://localhost:${config.API_PORT}/api/graphql (version ${config.APP_VERSION})`,
  );
});
