import { describe, expect, it } from 'vitest';
import {
  approverLine,
  holidaysText,
  sentAnnouncement,
  teammatesOutLines,
  workingDaysText,
} from './requestSummary';

describe('workingDaysText', () => {
  it.each<[number, string]>([
    [5, '5 working days'],
    [1, '1 working day'],
    [0.5, '0.5 working days'],
    [2.5, '2.5 working days'],
  ])('writes %d as %j', (days, text) => {
    expect(workingDaysText(days)).toBe(text);
  });
});

describe('holidaysText', () => {
  const holiday = (name: string) => ({ name });
  it.each<[string[], string]>([
    [[], 'no holidays in range'],
    [['Christmas Day'], "Christmas Day isn't counted"],
    [['Christmas Eve', 'Christmas Day'], "Christmas Eve and Christmas Day aren't counted"],
    [
      ['Christmas Eve', 'Christmas Day', "New Year's Day"],
      "Christmas Eve, Christmas Day and New Year's Day aren't counted",
    ],
  ])('writes %j', (names, text) => {
    expect(holidaysText(names.map(holiday))).toBe(text);
  });
});

describe('teammatesOutLines', () => {
  const out = (displayName: string, startDate: string, endDate: string) => ({
    employee: { displayName },
    startDate,
    endDate,
  });
  const request = { startDate: '2027-02-15', endDate: '2027-02-19' };

  it('names each teammate with only the days that overlap the request', () => {
    expect(
      teammatesOutLines(
        [
          out('Ravi Kumar', '2027-02-17', '2027-02-18'),
          out('Nina Alvarez', '2027-02-10', '2027-02-16'),
        ],
        request,
        '2026-12-15',
      ),
    ).toEqual([
      'Ravi Kumar is also out Feb 17 – 18, 2027.',
      'Nina Alvarez is also out Feb 15 – 16, 2027.',
    ]);
  });

  it('names three, then counts the rest', () => {
    const five = ['A', 'B', 'C', 'D', 'E'].map((name) => out(name, '2027-02-15', '2027-02-15'));
    const lines = teammatesOutLines(five, request, '2027-01-04');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe('A is also out Feb 15.');
    expect(lines[3]).toBe('2 more teammates are also out.');
    expect(teammatesOutLines(five.slice(0, 4), request, '2027-01-04')[3]).toBe(
      '1 more teammate is also out.',
    );
  });

  it('is empty when nobody is out', () => {
    expect(teammatesOutLines([], request, '2026-12-15')).toEqual([]);
  });
});

describe('approverLine and sentAnnouncement', () => {
  it('name the approver, or say it is approved automatically', () => {
    const marcus = { displayName: 'Marcus Lee' };
    expect(approverLine(marcus)).toBe('Your request will go to Marcus Lee for approval.');
    expect(approverLine(null)).toBe('It will be approved automatically.');
    expect(sentAnnouncement(marcus)).toBe('Request sent to Marcus Lee');
    expect(sentAnnouncement(null)).toBe('Request approved automatically');
  });
});
