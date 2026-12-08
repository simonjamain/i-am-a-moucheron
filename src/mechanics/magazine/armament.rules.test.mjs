import assert from 'node:assert/strict';
import test from 'node:test';
import { canUseWeapon, gunOf, pilotGunOf, triggerMagazine } from './armament.rules.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { seatsOf } from '../seating/seat-posts.rules.ts';

test('every magazine is fired from a seat its vehicle has', () => {
  for (const [type, { magazines, seating }] of Object.entries(VEHICLES))
    for (const [key, magazine] of Object.entries(magazines))
      assert.ok(seatsOf(seating).includes(magazine.seat), `${type}.${key} on ${magazine.seat}`);
});

test('a seat fires only the magazines the table gives it', () => {
  assert.equal(canUseWeapon('tank', 'cannon', 'he'), true);
  assert.equal(canUseWeapon('tank', 'top', 'he'), false);
  assert.equal(canUseWeapon('bomber', 'pilot', 'pilot'), false);
  assert.equal(canUseWeapon('flyingcastor', 'pilot', 'pilot'), false);
  assert.equal(canUseWeapon('tank', 'cannon', 'toString'), false);
});

test("a seat's trigger fires its machine gun first, else its trigger weapon", () => {
  assert.equal(triggerMagazine('tank', 'cannon'), 'coax');
  assert.equal(triggerMagazine('interceptor', 'pilot'), 'pilot');
  assert.equal(triggerMagazine('helicopter', 'pilot'), 'rocket');
  assert.equal(triggerMagazine('flaktruck', 'cannon'), 'proximity');
  assert.equal(triggerMagazine('bomber', 'pilot'), '');
});

test('a machine gun fires its own projectile, the standard one by default', () => {
  assert.equal(gunOf('castor', 'pilot')?.projectile, 'castorGun');
  assert.equal(gunOf('tank', 'coax')?.projectile, 'coax');
  assert.equal(gunOf('medbomber', 'tail')?.projectile, 'mg');
  assert.equal(gunOf('tank', 'he'), undefined);
});

test("a bombers' pilot has no machine gun, a fighter's pilot does", () => {
  assert.equal(pilotGunOf('medbomber'), undefined);
  assert.equal(pilotGunOf('interceptor')?.projectile, 'mg');
});
