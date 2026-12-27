import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATTACHMENTS_BY_WEAPON, CAMO_OPTIONS, WEAPON_SLOTS } from './loadout.ts';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  TRANSLATIONS,
  formatLocalizedEffectTags,
  formatLocalizedRoomCode,
  getAttachmentText,
  getCamoText,
  getHqRoomLabel,
  getHqSecondFloorLabel,
  getHqTerraceLabel,
  getSectorCodeLabel,
  getSectorText,
  localizeKillFeedEntry,
  localizeMpError,
  resolveLanguage,
  type LanguageCode,
} from './i18n.ts';

function collectLeaves(obj: unknown, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'string') {
        out.set(path, v);
      } else {
        for (const [ck, cv] of collectLeaves(v, path)) {
          out.set(ck, cv);
        }
      }
    }
  }
  return out;
}

test('all four languages have identical non-empty translation key sets', () => {
  const base = collectLeaves(TRANSLATIONS.az);
  assert.ok(base.size > 120, `expected rich dictionary, got ${base.size} keys`);

  for (const opt of SUPPORTED_LANGUAGES) {
    const cur = collectLeaves(TRANSLATIONS[opt.code]);
    assert.deepEqual(
      Array.from(cur.keys()).sort(),
      Array.from(base.keys()).sort(),
      `key mismatch in language "${opt.code}"`
    );
    for (const [k, v] of cur.entries()) {
      assert.ok(v.trim().length > 0, `empty translation for ${opt.code}:${k}`);
    }
  }
});

test('every weapon attachment and camo has a translation in all four languages', () => {
  const weaponIds = Object.keys(WEAPON_SLOTS) as Array<keyof typeof WEAPON_SLOTS>;
  for (const opt of SUPPORTED_LANGUAGES) {
    const lang: LanguageCode = opt.code;
    for (const camo of CAMO_OPTIONS) {
      const txt = getCamoText(lang, camo.id);
      assert.ok(txt.name.trim().length > 0, `missing camo name ${lang}:${camo.id}`);
      assert.ok(txt.note.trim().length > 0, `missing camo note ${lang}:${camo.id}`);
    }
    for (const wid of weaponIds) {
      for (const slot of WEAPON_SLOTS[wid]) {
        const list = ATTACHMENTS_BY_WEAPON[wid][slot] ?? [];
        for (const att of list) {
          const key = `${wid}:${slot}:${att.id}`;
          assert.ok(key in TRANSLATIONS[lang].attachments, `missing attachment key ${lang}:${key}`);
          const localized = getAttachmentText(lang, wid, att);
          assert.ok(localized.name.trim().length > 0);
          assert.ok(localized.note.trim().length > 0);
          const tags = formatLocalizedEffectTags(lang, att);
          for (const tag of tags) {
            assert.ok(tag.text.trim().length > 0);
          }
        }
      }
    }
    for (const sec of ['A', 'B', 'C', 'D', 'E', 'F'] as const) {
      const st = getSectorText(lang, sec);
      assert.ok(st.name.trim().length > 0);
      assert.ok(st.label.trim().length > 0);
    }
  }
});

test('resolveLanguage falls back cleanly to default az', () => {
  assert.equal(resolveLanguage('az'), 'az');
  assert.equal(resolveLanguage('tr'), 'tr');
  assert.equal(resolveLanguage('en'), 'en');
  assert.equal(resolveLanguage('ru'), 'ru');
  assert.equal(resolveLanguage('fr'), DEFAULT_LANGUAGE);
  assert.equal(resolveLanguage(null), DEFAULT_LANGUAGE);
  assert.equal(resolveLanguage(undefined), DEFAULT_LANGUAGE);
});

test('core UI strings are distinct across az, tr, en, ru', () => {
  assert.equal(TRANSLATIONS.az.pause.title, 'FASİLƏ');
  assert.equal(TRANSLATIONS.tr.pause.title, 'DURAKLATILDI');
  assert.equal(TRANSLATIONS.en.pause.title, 'PAUSED');
  assert.equal(TRANSLATIONS.ru.pause.title, 'ПАУЗА');

  const victoryTitles = new Set(SUPPORTED_LANGUAGES.map((l) => TRANSLATIONS[l.code].gameover.victoryTitle));
  assert.equal(victoryTitles.size, 4);

  const deployLabels = new Set(SUPPORTED_LANGUAGES.map((l) => TRANSLATIONS[l.code].gunsmith.deploy));
  assert.equal(deployLabels.size, 4);
});

test('killfeed, room code, and multiplayer error helpers localize properly', () => {
  const kfRu = localizeKillFeedEntry('ru', { killer: 'SİZ', victim: 'Müttəfiq', weapon: 'Süngü' });
  assert.equal(kfRu.killer, 'ВЫ');
  assert.equal(kfRu.victim, 'Союзник');
  assert.equal(kfRu.weapon, 'Штык');

  assert.equal(formatLocalizedRoomCode('en', 'ÜMUMİ'), 'PUBLIC');
  assert.equal(formatLocalizedRoomCode('tr', 'ÜMUMİ'), 'GENEL');
  assert.equal(formatLocalizedRoomCode('ru', 'A7K9M2'), 'A7K9M2');

  assert.equal(localizeMpError('en', 'peerUnavailable'), 'No active room found with that code');
  assert.equal(localizeMpError('ru', 'Siqnal serveri ilə əlaqə kəsildi'), 'Потеряна связь с сигнальным сервером');

  const grenadeEn = localizeKillFeedEntry('en', { killer: 'SİZ', victim: 'Viper', weapon: 'QUMBARA' });
  assert.equal(grenadeEn.weapon, 'Grenade');
  assert.equal(getHqRoomLabel('en', 'atrium-south', 'Fallback', false), 'HQ: South Entry Hall');
  assert.equal(getHqRoomLabel('ru', '2f-north-sniper', 'Fallback', true), 'Штаб 2Э: Северная позиция');
  assert.equal(getHqTerraceLabel('tr', 'west'), 'HQ 2K: Batı Depo Terası');
  assert.equal(getHqSecondFloorLabel('en'), 'HQ: 2nd Floor');
  assert.equal(getSectorCodeLabel('ru', 'B'), 'СЕКТОР B');
});
