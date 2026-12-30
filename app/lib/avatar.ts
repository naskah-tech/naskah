export const avatarPalette = [
  "#d7b36a", "#f2d99d", "#f7c6a3", "#f0a35e",
  "#e89aab", "#c4364e", "#741323", "#b9a2dd",
  "#6b3fa0", "#98bbe0", "#2f5d9e", "#8fc6a1",
  "#2f7d5b", "#1f3d3a", "#2b2b3a", "#fffaf2",
];

function parseHex(hex: string) {
  const value = parseInt(hex.replace("#", ""), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function mixHex(hex: string, target: string, amount: number) {
  const a = parseHex(hex);
  const b = parseHex(target);
  const mix = (x: number, y: number) =>
    Math.round(x + (y - x) * amount).toString(16).padStart(2, "0");
  return `#${mix(a.r, b.r)}${mix(a.g, b.g)}${mix(a.b, b.b)}`;
}

// Latar terang -> huruf gelap, latar gelap -> huruf terang
export function getContrastColor(hex: string) {
  const { r, g, b } = parseHex(hex);
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  return luminance > 0.4 ? "#3a0f18" : "#fffaf2";
}

export function avatarStyle(hex: string) {
  return {
    background: `linear-gradient(145deg, ${mixHex(hex, "#ffffff", 0.25)}, ${hex})`,
    color: getContrastColor(hex),
  };
}