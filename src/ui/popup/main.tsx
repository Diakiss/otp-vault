import { render } from 'preact';
import { App } from './App.tsx';

const root = document.getElementById('app');
if (root === null) {
  throw new Error('Élément #app introuvable dans popup.html');
}
render(<App />, root);
