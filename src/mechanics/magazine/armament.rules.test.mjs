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
  assert.equal(canUseWeapon(VEHICLES.tank.magazines, 'cannon', 'he'), true);
  assert.equal(canUseWeapon(VEHICLES.tank.magazines, 'top', 'he'), false);
  assert.equal(canUseWeapon(VEHICLES.bomber.magazines, 'pilot', 'pilot'), false);
  assert.equal(canUseWeapon(VEHICLES.flyingcastor.magazines, 'pilot', 'pilot'), false);
  assert.equal(canUseWeapon(VEHICLES.tank.magazines, 'cannon', 'toString'), false);
});

test("a seat's trigger fires its machine gun first, else its trigger weapon", () => {
  assert.equal(triggerMagazine(VEHICLES.tank.magazines, 'cannon'), 'coax');
  assert.equal(triggerMagazine(VEHICLES.interceptor.magazines, 'pilot'), 'pilot');
  assert.equal(triggerMagazine(VEHICLES.helicopter.magazines, 'pilot'), 'rocket');
  assert.equal(triggerMagazine(VEHICLES.flaktruck.magazines, 'cannon'), 'proximity');
  assert.equal(triggerMagazine(VEHICLES.bomber.magazines, 'pilot'), '');
});

test('a machine gun fires its own projectile, the standard one by default', () => {
  assert.equal(gunOf(VEHICLES.castor.magazines, 'pilot')?.projectile, 'castorGun');
  assert.equal(gunOf(VEHICLES.tank.magazines, 'coax')?.projectile, 'coax');
  assert.equal(gunOf(VEHICLES.medbomber.magazines, 'tail')?.projectile, 'mg');
  assert.equal(gunOf(VEHICLES.tank.magazines, 'he'), undefined);
});

test("a bombers' pilot has no machine gun, a fighter's pilot does", () => {
  assert.equal(pilotGunOf(VEHICLES.medbomber.magazines), undefined);
  assert.equal(pilotGunOf(VEHICLES.interceptor.magazines)?.projectile, 'mg');
});
