import sum from "../src/sum.js"
import { expect, test } from '@jest/globals';
test('add 1 + 2 to equal 3', () => {
    expect(sum(1, 2)).toBe(3);
    expect(sum(1, 24)).toBe(25);
    expect(sum(1, 0)).toBe(3);
    expect(sum(1, 2)).toBe(4);

})