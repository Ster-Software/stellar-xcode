import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeSwipe, rotated, rotationOf } from '../shared/orientation.js';

test('rotating left and right goes round, as Simulator.app does', () => {
  // Rotate Left (⌘←) turns the device anticlockwise: Home ends up on the right, landscape right.
  assert.equal(rotated('PORTRAIT', 'left'), 'LANDSCAPE_RIGHT');
  assert.equal(rotated('LANDSCAPE_RIGHT', 'left'), 'PORTRAIT_UPSIDE_DOWN');
  assert.equal(rotated('PORTRAIT_UPSIDE_DOWN', 'left'), 'LANDSCAPE_LEFT');
  assert.equal(rotated('LANDSCAPE_LEFT', 'left'), 'PORTRAIT');
  assert.equal(rotated('PORTRAIT', 'right'), 'LANDSCAPE_LEFT');
  assert.equal(rotated('UNKNOWN', 'right'), 'LANDSCAPE_LEFT', 'unknown counts as portrait');
  // Rotate Left shows the device turned anticlockwise (270° clockwise), Rotate Right clockwise.
  assert.equal(rotationOf(rotated('PORTRAIT', 'left')), 270);
  assert.equal(rotationOf(rotated('PORTRAIT', 'right')), 90);
});

test('how far the device is shown turned', () => {
  assert.deepEqual(['PORTRAIT', 'LANDSCAPE_LEFT', 'PORTRAIT_UPSIDE_DOWN', 'LANDSCAPE_RIGHT', 'FACE_UP'].map(rotationOf), [0, 90, 180, 270, 0]);
});

test('a swipe up from the bottom edge as the user sees it goes home, however the device is turned', () => {
  const screen = { width: 400, height: 800 };
  assert.ok(homeSwipe({ x: 200, y: 790 }, { x: 200, y: 600 }, screen, 'PORTRAIT'));
  assert.ok(!homeSwipe({ x: 200, y: 400 }, { x: 200, y: 200 }, screen, 'PORTRAIT'));
  // Landscape left (shown a quarter turn clockwise): the bottom as seen is the picture's right edge, up is towards 0.
  assert.ok(homeSwipe({ x: 395, y: 400 }, { x: 200, y: 400 }, screen, 'LANDSCAPE_LEFT'));
  assert.ok(!homeSwipe({ x: 200, y: 790 }, { x: 200, y: 600 }, screen, 'LANDSCAPE_LEFT'));
  assert.ok(homeSwipe({ x: 5, y: 400 }, { x: 200, y: 400 }, screen, 'LANDSCAPE_RIGHT'));
  assert.ok(homeSwipe({ x: 200, y: 5 }, { x: 200, y: 200 }, screen, 'PORTRAIT_UPSIDE_DOWN'));
});
