import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTNER_AREA_HINT, partnerAreaHint, partnerAreaUpdateKinds, partnerAreas, partnerOutdoorSpace, partnerTagSuggestions, partnerTagIcon, tagLabel } from './partnerVenueControls.js';
const pub = { typeCategory: 'Bar', typeLabel: 'Pub & Beer Garden', tags: ['Beer Garden'] };
const stay = { typeCategory: 'Serviced apartment', roomTypes: [{ source: 'estimated', orientation: 'W' }] };
test('a beer garden pub reports on its main room and its garden', () => {
    const areas = partnerAreas(pub);
    assert.deepEqual(areas, [{ id: 'inside', name: 'Main room', kind: 'inside' }, { id: 'outside', name: 'Beer garden', kind: 'open' }]);
    // No fireplace or fire pit in the listing, so neither is offered.
    assert.deepEqual(areas.map(area => partnerAreaUpdateKinds(area, pub)), [['aircon'], ['heaters', 'umbrellas', 'sunshine', 'shelter']]);
    const firePit = { ...pub, tags: ['Beer Garden', 'Fire Pit'] };
    assert.deepEqual(partnerAreaUpdateKinds(areas[1], firePit), ['heaters', 'umbrellas', 'firepit', 'sunshine', 'shelter']);
    // A "Covered" tag makes the outdoor space a covered one: heaters and café blinds, no umbrellas.
    const covered = partnerAreas({ ...pub, tags: ['Beer Garden', 'Covered'] })[1];
    assert.equal(covered.kind, 'covered');
    assert.deepEqual(partnerAreaUpdateKinds(covered, pub), ['heaters', 'blinds', 'sunshine', 'shelter']);
});

test('the manager’s own areas replace the listing’s, keeping only name and kind', () => {
    const saved = [{ id: 'a1', name: 'Front bar', kind: 'inside', dogs: 'welcome' }, { id: 'a2', name: 'Rooftop', kind: 'open' }];
    assert.deepEqual(partnerAreas(pub, { saved }), [{ id: 'a1', name: 'Front bar', kind: 'inside' }, { id: 'a2', name: 'Rooftop', kind: 'open' }]);
    assert.deepEqual(partnerAreas(pub, { saved: [] }), partnerAreas(pub));
});
test('a stored "Cozy" tag is read as "Cosy", and every other tag as it is', () => {
    assert.equal(tagLabel('Cozy'), 'Cosy');
    assert.equal(tagLabel('Cozy Inside'), 'Cosy Inside');
    assert.equal(tagLabel('warm and cozy'), 'warm and cosy');
    for (const tag of ['Cosy Inside', 'Beer Garden', "Cozzi's corner", '']) assert.equal(tagLabel(tag), tag);
});
test('facade estimates do not invent balconies or food venue controls for stays', () => {
    assert.equal(partnerOutdoorSpace(stay), null);
    assert.deepEqual(partnerAreas(stay), []);
    // A private balcony is the guest's: staff don't post updates for it.
    assert.deepEqual(partnerAreas({ ...stay, roomTypes: [{ hasBalcony: true }] }), []);
    const pool = { ...stay, hasPool: true, hasHeaters: true };
    assert.deepEqual(partnerAreas(pool), [{ id: 'outside', name: 'Pool area', kind: 'open' }]);
    assert.deepEqual(partnerAreaUpdateKinds(partnerAreas(pool)[0], pool), ['heaters', 'umbrellas']);
});
test('indoor-only venues have no outdoor updates and stay tags omit bar suggestions', () => {
    assert.deepEqual(partnerAreas({ typeLabel: 'Cafe', tags: ['Indoor only'] }).map(area => area.kind), ['inside']);
    assert.ok(!partnerTagSuggestions(stay).some(t => /screens|cocktails|late night|firepit/i.test(t)));
    assert.equal(partnerTagIcon('Heaters'), 'heater');
});

test('communal pool and terrace never borrow room facade geometry', () => {
    const room = { name: 'West room', orientation: 'W', hasBalcony: true };
    for (const space of [{ hasPool: true }, { hasTerrace: true }]) {
        const area = partnerOutdoorSpace({ ...stay, ...space, roomTypes: [room] });
        assert.equal(area.communal, true);
        assert.equal(area.room, undefined);
    }
    const outdoor = partnerOutdoorSpace({ ...stay, roomTypes: [{ hasOutdoorArea: true }] });
    assert.equal(outdoor.label, 'outdoor area');
});

const unionHotel = { id: 'union-hotel', typeCategory: 'Bar', typeLabel: 'Pub & Restaurant',
    tags: ['live-music', 'food-available'], heating: 'traditional-fireplace' };

test('a pub with no outdoor tags has its main room, and a prompt to add an outdoor area', () => {
    const areas = partnerAreas(unionHotel);
    assert.deepEqual(areas.map(area => area.name), ['Main room']);
    assert.deepEqual(partnerAreaUpdateKinds(areas[0], unionHotel), ['aircon', 'fireplace']);
    assert.equal(partnerAreaHint(areas, unionHotel), PARTNER_AREA_HINT);
    assert.equal(partnerAreaHint(partnerAreas(pub), pub), null);
    // An outdoor area the manager added counts, whatever the tags say.
    assert.equal(partnerAreaHint([...areas, { id: 'a2', name: 'Footpath tables', kind: 'open' }], unionHotel), null);
});

test('previewed "Beer Garden" adds the garden without changing the venue', () => {
    const previewed = [...unionHotel.tags, 'Beer Garden'];
    assert.equal(partnerOutdoorSpace(unionHotel, previewed).label, 'beer garden');
    assert.deepEqual(partnerAreas(unionHotel, { previewTags: previewed }).map(area => area.name), ['Main room', 'Beer garden']);
    assert.equal(partnerAreaHint(partnerAreas(unionHotel, { previewTags: previewed }), unionHotel, previewed), null);
    assert.deepEqual(unionHotel.tags, ['live-music', 'food-available']);
    // Previewing fewer tags takes the outdoor space away again.
    const gardenPub = { ...pub, typeLabel: 'Pub' };
    assert.equal(partnerOutdoorSpace(gardenPub).label, 'beer garden');
    assert.equal(partnerOutdoorSpace(gardenPub, []), null);
});

test('a stay’s shared terrace gets umbrellas, and heaters only when its listing has them', () => {
    const terrace = { ...stay, hasTerrace: true };
    const [area] = partnerAreas(terrace);
    assert.deepEqual(area, { id: 'outside', name: 'Terrace', kind: 'open' });
    assert.deepEqual(partnerAreaUpdateKinds(area, terrace), ['umbrellas']);
    assert.deepEqual(partnerAreaUpdateKinds(area, terrace, ['Heaters']), ['heaters', 'umbrellas']);
    assert.equal(partnerAreaHint(partnerAreas(stay), stay), null, 'stays aren’t asked for a beer garden');
});

test('non-food, non-stay venues have no areas', () => {
    assert.deepEqual(partnerAreas({ typeCategory: 'Bar', typeLabel: 'Gallery' }), []);
    assert.equal(partnerAreaHint([], { typeCategory: 'Bar', typeLabel: 'Gallery' }), null);
});
