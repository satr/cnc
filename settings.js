// SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  function decimal(text) {
    const value = String(text).trim();
    return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value) ? Number(value.replace(',', '.')) : NaN;
  }

  const key = 'ddcs-nc-simulator-v1';
  function load(storage) {
    try {
      return JSON.parse(storage.getItem(key)) || {};
    } catch {
      return {};
    }
  }

  function store(storage, settings) {
    try {
      storage.setItem(key, JSON.stringify(settings));
      return true;
    } catch {
      return false;
    }
  }

  const settings = {decimal, load, store};
  if (typeof module !== 'undefined') module.exports = settings;
  else globalThis.DdcsSettings = settings;
}());
