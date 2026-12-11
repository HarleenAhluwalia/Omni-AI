import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimer, updateTimer as step, formatTime } from '../src/pages/studyTimerLogic.js';
test('defaults and formatting', () => { assert.equal(formatTime(createTimer().remaining), '25:00'); assert.equal(formatTime(1), '00:01'); });
test('pause and resume preserve remaining time', () => { let s = step(createTimer(), {type:'start', now:1000}); s = step(s,{type:'pause',now:11000}); assert.equal(s.remaining,1490000); s=step(s,{type:'start',now:20000}); assert.equal(s.deadline,1510000); });
test('late tick completes focus once and prepares break', () => { let s=step(createTimer(),{type:'start',now:0}); s=step(s,{type:'tick',now:1600000}); assert.equal(s.mode,'break'); assert.equal(s.remaining,300000); assert.equal(s.completed,1); assert.equal(s.deadline,null); assert.equal(step(s,{type:'tick',now:1700000}),s); });
test('break completion does not count as focus', () => { let s=step(createTimer(),{type:'mode',mode:'break'}); s=step(s,{type:'start',now:0}); s=step(s,{type:'tick',now:300000}); assert.equal(s.mode,'focus'); assert.equal(s.completed,0); });
test('reset stops and restores duration', () => { let s=step(createTimer(),{type:'start',now:0}); s=step(s,{type:'reset'}); assert.equal(s.deadline,null); assert.equal(s.remaining,1500000); });
test('settings validate and cannot change while running', () => { let s=createTimer(); assert.equal(step(s,{type:'settings',focus:0,rest:5}),s); s=step(s,{type:'settings',focus:1,rest:2}); assert.equal(s.remaining,60000); s=step(s,{type:'start',now:0}); assert.equal(step(s,{type:'settings',focus:3,rest:4}),s); });
