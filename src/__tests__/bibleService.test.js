'use strict';

jest.mock('axios');
const axios = require('axios');
const BibleService = require('../bibleService');

let service;

beforeEach(() => {
  service = new BibleService();
  jest.clearAllMocks();
});

// ─── cleanText ────────────────────────────────────────────────────────────────

describe('cleanText', () => {
  test('strips HTML tags', () => {
    expect(service.cleanText('<p>Hello world</p>')).toBe('Hello world');
  });

  test('strips verse number brackets like [1] and [12]', () => {
    expect(service.cleanText('[1] In the beginning [2] God')).toBe('In the beginning God');
  });

  test('strips leading verse numbers at line start', () => {
    expect(service.cleanText('1 In the beginning\n2 God created')).toBe('In the beginning God created');
  });

  test('collapses newlines into spaces', () => {
    expect(service.cleanText('Hello\n\nWorld')).toBe('Hello World');
  });

  test('collapses multiple spaces', () => {
    expect(service.cleanText('Hello   World')).toBe('Hello World');
  });

  test('handles mixed HTML and verse numbers', () => {
    expect(service.cleanText('<p>[1] In the beginning</p>')).toBe('In the beginning');
  });

  test('trims leading and trailing whitespace', () => {
    expect(service.cleanText('  Hello  ')).toBe('Hello');
  });
});

// ─── normalize ────────────────────────────────────────────────────────────────

describe('normalize', () => {
  test('lowercases and trims', () => {
    expect(service.normalize('  Hello World  ')).toBe('hello world');
  });

  test('strips accents', () => {
    expect(service.normalize('Josué')).toBe('josue');
  });

  test('strips apostrophes', () => {
    expect(service.normalize("Noah's Ark")).toBe('noahs ark');
  });

  test('collapses punctuation to single spaces', () => {
    expect(service.normalize('Adam--and--Eve')).toBe('adam and eve');
  });
});

// ─── getBookCode ──────────────────────────────────────────────────────────────

describe('getBookCode', () => {
  test('returns code for English book name', () => {
    expect(service.getBookCode('genesis')).toBe('GEN');
    expect(service.getBookCode('john')).toBe('JHN');
    expect(service.getBookCode('revelation')).toBe('REV');
  });

  test('is case-insensitive', () => {
    expect(service.getBookCode('Psalms')).toBe('PSA');
    expect(service.getBookCode('PSALMS')).toBe('PSA');
    expect(service.getBookCode('psalms')).toBe('PSA');
  });

  test('accepts psalm (singular)', () => {
    expect(service.getBookCode('psalm')).toBe('PSA');
  });

  test('accepts revelations (common mispronunciation)', () => {
    expect(service.getBookCode('revelations')).toBe('REV');
  });

  test('throws for unknown book', () => {
    expect(() => service.getBookCode('foobar')).toThrow('Unknown book');
  });
});

// ─── validateReference ────────────────────────────────────────────────────────

describe('validateReference', () => {
  test('passes for valid book, chapter, verse', () => {
    expect(() => service.validateReference('John', 3, 16)).not.toThrow();
  });

  test('passes when verse is omitted', () => {
    expect(() => service.validateReference('John', 3)).not.toThrow();
  });

  test('throws for non-numeric chapter', () => {
    expect(() => service.validateReference('John', 'abc', 16)).toThrow('Invalid reference format');
  });

  test('throws for injection attempt in book name', () => {
    expect(() => service.validateReference('John; DROP TABLE', 3, 16)).toThrow('Invalid reference format');
  });

  test('throws for negative verse number', () => {
    expect(() => service.validateReference('John', 3, -1)).toThrow('Invalid reference format');
  });
});

// ─── isValidVersion ───────────────────────────────────────────────────────────

describe('isValidVersion', () => {
  test('returns true for all supported versions', () => {
    ['KJV', 'NIV', 'NASB', 'NLT', 'NKJV', 'ASV'].forEach(v => {
      expect(service.isValidVersion(v)).toBe(true);
    });
  });

  test('is case-insensitive', () => {
    expect(service.isValidVersion('kjv')).toBe(true);
    expect(service.isValidVersion('niv')).toBe(true);
  });

  test('returns false for unsupported version', () => {
    expect(service.isValidVersion('MSG')).toBe(false);
    expect(service.isValidVersion('')).toBe(false);
  });
});

// ─── findStory ────────────────────────────────────────────────────────────────

describe('findStory', () => {
  test('finds story by exact lowercase key', () => {
    const story = service.findStory('david and goliath');
    expect(story).not.toBeNull();
    expect(story.ref).toBe('1SA.17.1-1SA.17.58');
  });

  test('is case-insensitive', () => {
    const story = service.findStory('David And Goliath');
    expect(story).not.toBeNull();
  });

  test('finds Noah by partial match', () => {
    const story = service.findStory('Noah');
    expect(story).not.toBeNull();
    expect(story.ref).toBe('GEN.6.9-GEN.9.17');
  });

  test('finds prodigal son', () => {
    const story = service.findStory('The Prodigal Son');
    expect(story).not.toBeNull();
    expect(story.ref).toBe('LUK.15.11-LUK.15.32');
  });

  test('finds Christmas story', () => {
    const story = service.findStory('Christmas');
    expect(story).not.toBeNull();
    expect(story.ref).toBe('LUK.2.1-LUK.2.20');
  });

  test('returns null for completely unknown story', () => {
    expect(service.findStory('something completely unknown xyz')).toBeNull();
  });
});

// ─── getChapter ───────────────────────────────────────────────────────────────

describe('getChapter', () => {
  const mockResponse = (content, reference) => ({
    data: { data: { content, reference } }
  });

  test('calls the /chapters/ endpoint, not /passages/', async () => {
    axios.get.mockResolvedValue(mockResponse('In the beginning God created', 'Genesis 1'));

    await service.getChapter('Genesis', 1, 'KJV');

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain('/chapters/');
    expect(url).not.toContain('/passages/');
  });

  test('builds correct chapter reference GEN.1', async () => {
    axios.get.mockResolvedValue(mockResponse('Text', 'Genesis 1'));

    await service.getChapter('Genesis', 1, 'KJV');

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain('GEN.1');
  });

  test('uses correct bible version ID for Psalms 91 in KJV', async () => {
    axios.get.mockResolvedValue(mockResponse('He who dwells', 'Psalms 91'));

    await service.getChapter('Psalms', 91, 'KJV');

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain(service.bibleVersions.KJV);
    expect(url).toContain('PSA.91');
  });

  test('uses NIV version ID when requested', async () => {
    axios.get.mockResolvedValue(mockResponse('Text', 'Psalms 23'));

    await service.getChapter('Psalms', 23, 'NIV');

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain(service.bibleVersions.NIV);
  });

  test('defaults to KJV when no version specified', async () => {
    axios.get.mockResolvedValue(mockResponse('Text', 'John 3'));

    await service.getChapter('John', 3);

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain(service.bibleVersions.KJV);
  });

  test('returns cleaned text and version in result', async () => {
    axios.get.mockResolvedValue(mockResponse('<p>[1] In the beginning</p>', 'Genesis 1'));

    const result = await service.getChapter('Genesis', 1, 'KJV');

    expect(result.text).toBe('In the beginning');
    expect(result.version).toBe('KJV');
    expect(result.reference).toBe('Genesis 1');
  });

  test('sends api-key header', async () => {
    axios.get.mockResolvedValue(mockResponse('Text', 'John 1'));

    await service.getChapter('John', 1, 'KJV');

    const config = axios.get.mock.calls[0][1];
    expect(config.headers['api-key']).toBeTruthy();
  });

  test('throws when API returns empty data', async () => {
    axios.get.mockResolvedValue({ data: {} });
    await expect(service.getChapter('Genesis', 1)).rejects.toThrow();
  });

  test('throws for unknown book', async () => {
    await expect(service.getChapter('Foobar', 1)).rejects.toThrow();
  });
});

// ─── getVerse ─────────────────────────────────────────────────────────────────

describe('getVerse', () => {
  test('calls /passages/ with correct verse reference', async () => {
    axios.get.mockResolvedValue({
      data: { data: { content: 'For God so loved the world', reference: 'John 3:16' } }
    });

    await service.getVerse('John', 3, 16, 'KJV');

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain('/passages/');
    expect(url).toContain('JHN.3.16');
  });

  test('returns cleaned text', async () => {
    axios.get.mockResolvedValue({
      data: { data: { content: '<p>[16] For God so loved the world</p>', reference: 'John 3:16' } }
    });

    const result = await service.getVerse('John', 3, 16, 'KJV');
    expect(result.text).toBe('For God so loved the world');
  });

  test('throws for invalid reference', async () => {
    await expect(service.getVerse('John', 'abc', 16)).rejects.toThrow();
  });
});

// ─── getPassage ───────────────────────────────────────────────────────────────

describe('getPassage', () => {
  test('calls /passages/ with start-to-end verse range', async () => {
    axios.get.mockResolvedValue({
      data: { data: { content: 'Text here', reference: 'John 3:16-18' } }
    });

    await service.getPassage('John', 3, 16, 18, 'KJV');

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain('/passages/');
    expect(url).toContain('JHN.3.16-JHN.3.18');
  });

  test('throws for invalid start verse', async () => {
    await expect(service.getPassage('John', 3, 'bad', 18)).rejects.toThrow();
  });
});

// ─── getStory ─────────────────────────────────────────────────────────────────

describe('getStory', () => {
  test('calls /passages/ with the story ref', async () => {
    axios.get.mockResolvedValue({
      data: { data: { content: 'David ran toward the Philistine', reference: '1 Samuel 17' } }
    });

    await service.getStory('1SA.17.1-1SA.17.58', 'David and Goliath', 'KJV');

    const url = axios.get.mock.calls[0][0];
    expect(url).toContain('/passages/');
    expect(url).toContain('1SA.17.1-1SA.17.58');
  });

  test('truncates very long passages with a note', async () => {
    const longText = 'x '.repeat(2300); // > 4500 chars
    axios.get.mockResolvedValue({
      data: { data: { content: longText, reference: 'Genesis 1' } }
    });

    const result = await service.getStory('GEN.1.1-GEN.2.3', 'The Creation', 'KJV');
    expect(result.text.length).toBeLessThanOrEqual(4600);
    expect(result.text).toContain('For the full passage');
  });

  test('returns title as reference', async () => {
    axios.get.mockResolvedValue({
      data: { data: { content: 'Some text', reference: 'Ignored' } }
    });

    const result = await service.getStory('GEN.6.9-GEN.9.17', "Noah's Ark", 'KJV');
    expect(result.reference).toBe("Noah's Ark");
  });
});
