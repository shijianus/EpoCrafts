import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PUBLIC_ROOM,ROOM_CODE_PATTERN,selectInitialRoom} from '../components/game/room-selection.mjs';

test('room forms use a valid HTML pattern and allow hyphenated codes',()=>{
 const pattern=new RegExp(`^(?:${ROOM_CODE_PATTERN})$`,'v');
 assert.ok(pattern.test('friends-mine'));
 assert.ok(pattern.test('abc'));
 assert.ok(!pattern.test('-mine'));
 assert.ok(!pattern.test('ab'));
 assert.ok(!pattern.test('a'.repeat(25)));
});

test('implicit entry upgrades the old public preference without changing the old room',()=>{
 assert.equal(DEFAULT_PUBLIC_ROOM,'v301-public');
 assert.equal(selectInitialRoom({savedRoom:'v271-public'}),DEFAULT_PUBLIC_ROOM);
 assert.equal(selectInitialRoom(),DEFAULT_PUBLIC_ROOM);
 assert.equal(selectInitialRoom({savedRoom:'world'}),DEFAULT_PUBLIC_ROOM);
 assert.equal(selectInitialRoom({urlRoom:null,savedRoom:null}),DEFAULT_PUBLIC_ROOM);
});

test('explicit room URLs have priority, including the historical world room',()=>{
 assert.equal(selectInitialRoom({urlRoom:'world',savedRoom:'v271-public'}),'world');
 assert.equal(selectInitialRoom({urlRoom:'friends-mine',savedRoom:'other-mine'}),'friends-mine');
 assert.equal(selectInitialRoom({urlRoom:'v271-public',savedRoom:'world'}),'v271-public');
});

test('valid saved custom rooms remain selected without an explicit room URL',()=>{
 assert.equal(selectInitialRoom({savedRoom:'my-original-mine'}),'my-original-mine');
 assert.equal(selectInitialRoom({urlRoom:'',savedRoom:'my-original-mine'}),'my-original-mine');
 assert.equal(selectInitialRoom({urlRoom:'?',savedRoom:'my-original-mine'}),'my-original-mine');
 assert.equal(selectInitialRoom({savedRoom:'-'}),DEFAULT_PUBLIC_ROOM);
});
