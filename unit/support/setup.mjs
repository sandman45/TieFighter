// Loaded before every unit test (see "test:unit" in package.json). Lets Node run
// the game's browser code as it is: three.js comes from npm instead of the web,
// and the page is a stand-in (see page.mjs).
import { register } from 'node:module';
import { installPage } from './page.mjs';

register('./loader.mjs', import.meta.url);
installPage();
