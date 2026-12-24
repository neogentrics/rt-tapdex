'use strict';
// Finding on a computer: find-core.js on the bonjour-service library.

const { finderOn } = require('./find-core.js');

const finder = ({ bonjour } = {}) => finderOn(() => {
  if (bonjour) return bonjour;
  const { Bonjour } = require('bonjour-service');
  return new Bonjour(undefined, () => {});     // a network fault must not crash the app
});

module.exports = { finder };
