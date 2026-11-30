// 🧪 সিক্রেটের মান ছাঁটার টেস্ট — চালান: `node --test workers/api/test.env.mjs`
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanValue, cleanEnv } from './src/env.js';
test('cleanValue: ফাঁকা জায়গা ও চারপাশের উদ্ধৃতিচিহ্ন ছাঁটে; মাঝের কিছু ছোঁয় না', () => {
  assert.equal(cleanValue('abc'), 'abc');
  assert.equal(cleanValue('  abc \n'), 'abc');
  assert.equal(cleanValue('"abc"'), 'abc');
  assert.equal(cleanValue("'abc'"), 'abc');
  assert.equal(cleanValue(' " abc " '), 'abc');
  assert.equal(cleanValue('a"b"c'), 'a"b"c');
  assert.equal(cleanValue('"abc'), '"abc');
  assert.equal(cleanValue('"'), '"');
  assert.equal(cleanValue('12345:AA-Bb_c'), '12345:AA-Bb_c');
});
test('cleanEnv: শুধু স্ট্রিং ছাঁটে, বাইন্ডিং-অবজেক্ট হুবহু রাখে, একই env-এ আবার হিসাব করে না', () => {
  const main = { fetch() {} };
  const env = { A: '"x"', B: ' y ', MAIN_WORKER: main };
  const c = cleanEnv(env);
  assert.equal(c.A, 'x');
  assert.equal(c.B, 'y');
  assert.equal(c.MAIN_WORKER, main);
  assert.equal(cleanEnv(env), c);
});
