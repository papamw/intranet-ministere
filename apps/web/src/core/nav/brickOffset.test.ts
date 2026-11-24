import { TAB_WIDTH, topRowOffset } from './brickOffset';

describe('topRowOffset', () => {
  it('ne décale pas quand l’écart est impair (6 en bas, 5 en haut)', () => {
    expect(topRowOffset(6, 5)).toBe(0);
    expect(topRowOffset(6, 3)).toBe(0);
  });

  it('ne décale pas non plus quand l’écart est pair : la rangée reste centrée sur l’axe', () => {
    expect(TAB_WIDTH / 2).toBe(84);
    expect(topRowOffset(6, 6)).toBe(0);
    expect(topRowOffset(6, 4)).toBe(0);
    expect(topRowOffset(7, 5)).toBe(0);
  });

  it('ne décale pas une rangée vide', () => {
    expect(topRowOffset(6, 0)).toBe(0);
    expect(topRowOffset(0, 5)).toBe(0);
  });
});
