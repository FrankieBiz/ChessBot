import assert from 'node:assert/strict';
import test from 'node:test';

import { scoreAfter, swingSentence } from '../swing-text.js';

const cp = (value) => ({ type: 'cp', value });
const say = (before, after, color = 'w', you = true) => swingSentence({ before, after, color, you });

test('a mistake says where the player stood and where they stand now', () => {
  assert.equal(say(cp(810), cp(-50)), 'You were winning (+8.1). Now the game is level (−0.5).');
  assert.equal(say(cp(20), cp(-950)), 'The game was level (+0.2). Now you are losing (−9.5).');
  assert.equal(say(cp(-200), cp(250), 'b'), 'You were ahead (−2.0). Now you are behind (+2.5).');
});

test('without a known player, or for the opponent, it names the side', () => {
  assert.equal(say(cp(-810), cp(0), 'b', false), 'Black was winning (−8.1). Now the game is level (0.0).');
  assert.equal(say(cp(300), cp(-300), 'w', false), 'White was ahead (+3.0). Now White is behind (−3.0).');
});

test('a swing inside one standing never claims more than happened', () => {
  assert.equal(say(cp(900), cp(500)), 'You are still winning, but by less (+9.0 to +5.0).');
  assert.equal(say(cp(-500), cp(-900)), 'You were already losing, and it got worse (−5.0 to −9.0).');
  assert.equal(say(cp(40), cp(-40)), 'The game stays level, but you gave up some ground (+0.4 to −0.4).');
  assert.equal(say(cp(150), cp(80)), 'You are still slightly ahead, but by less (+1.5 to +0.8).');
  // An edge of a pawn is not a level game.
  assert.equal(say(cp(90), cp(-950)), 'You were slightly ahead (+0.9). Now you are losing (−9.5).');
});

test('mates count as winning or losing for the right side', () => {
  assert.equal(say({ type: 'mate', value: 2 }, cp(0)), 'You were winning (M2). Now the game is level (0.0).');
  assert.equal(say(cp(0), { type: 'mate', value: 1 }, 'b'), 'The game was level (0.0). Now you are losing (M1).');
  assert.equal(say(cp(0), { type: 'mate', value: 1 }, 'w', false), 'The game was level (0.0). Now White is winning (M1).');
});

test('a missing evaluation says nothing', () => {
  assert.equal(say(null, cp(1)), '');
  assert.equal(say(cp(1), undefined), '');
});

test('a mate the player still has is counted from before the move, like the one they missed', () => {
  const mate = (value) => ({ type: 'mate', value });
  // Qxf7+ instead of Qg7#: the next position says mate in 1, but the move just played makes it two.
  for (const [color, sign] of [['w', 1], ['b', -1]]) {
    assert.deepEqual(scoreAfter({ next: mate(sign), color }), mate(2 * sign));
    // A mate against the player counts the same from both sides of the move.
    assert.deepEqual(scoreAfter({ next: mate(-3 * sign), color }), mate(-3 * sign));
  }
  assert.equal(say(mate(1), scoreAfter({ next: mate(1), color: 'w' })), 'You are still winning, but by less (M1 to M2).');
  assert.deepEqual(scoreAfter({ next: cp(180), played: cp(0), color: 'w' }), cp(180));
  assert.deepEqual(scoreAfter({ next: undefined, played: cp(7), color: 'w' }), cp(7));
});
