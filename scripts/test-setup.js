import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });

global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', {
  value: { userAgent: 'node.js' },
  configurable: true
});
global.requestAnimationFrame = (callback) => setTimeout(callback, 0);
global.cancelAnimationFrame = (id) => clearTimeout(id);

Object.keys(dom.window).forEach((property) => {
  if (typeof global[property] === 'undefined') {
    global[property] = dom.window[property];
  }
});
