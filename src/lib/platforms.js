// Plataformas incluidas de fábrica. El usuario puede editarlas, borrarlas o agregar más desde Ajustes.
// aliases: nombres normalizados (minúsculas, sin espacios ni símbolos) para emparejar con TheGamesDB.
export const DEFAULT_PLATFORMS = [
  // Nintendo
  ['NES', 'NES', '#c0392b', 'nes,nintendoentertainmentsystem,famicom'],
  ['Super Nintendo', 'SNES', '#8e7cc3', 'snes,supernintendo,supernintendoentertainmentsystem,superfamicom'],
  ['Nintendo 64', 'N64', '#2e9e5b', 'n64,nintendo64'],
  ['GameCube', 'GC', '#6a4fb3', 'gamecube,nintendogamecube,gc'],
  ['Wii', 'Wii', '#4aa3d6', 'wii'],
  ['Wii U', 'WiiU', '#1a8fc4', 'wiiu'],
  ['Nintendo Switch', 'NSW', '#e4002b', 'switch,nintendoswitch'],
  ['Game Boy', 'GB', '#8a9a5b', 'gameboy,gb'],
  ['Game Boy Color', 'GBC', '#7b3fa0', 'gameboycolor,gbc'],
  ['Game Boy Advance', 'GBA', '#4b3fa0', 'gameboyadvance,gba'],
  ['Nintendo DS', 'NDS', '#9aa0a6', 'nintendods,ds,nds'],
  ['Nintendo 3DS', '3DS', '#c8102e', 'nintendo3ds,3ds'],
  // Sony
  ['PlayStation', 'PS1', '#7c8087', 'playstation,ps1,psx,psone'],
  ['PlayStation 2', 'PS2', '#1f3a93', 'playstation2,ps2'],
  ['PlayStation 3', 'PS3', '#23272f', 'playstation3,ps3'],
  ['PlayStation 4', 'PS4', '#0b57d0', 'playstation4,ps4'],
  ['PlayStation 5', 'PS5', '#2d6cdf', 'playstation5,ps5'],
  ['PSP', 'PSP', '#3b4252', 'psp,playstationportable,sonypsp'],
  ['PS Vita', 'VITA', '#0a7ea4', 'psvita,playstationvita,vita'],
  // Microsoft
  ['Xbox', 'XBOX', '#4c8c2b', 'xbox,microsoftxbox'],
  ['Xbox 360', 'X360', '#6bb82d', 'xbox360'],
  ['Xbox One', 'XONE', '#107c10', 'xboxone'],
  ['Xbox Series X|S', 'XSX', '#0e6b3a', 'xboxseriesxs,xboxseriesx,xboxseries,xboxseriess'],
  // Sega
  ['Master System', 'SMS', '#c0392b', 'mastersystem,segamastersystem,sms'],
  ['Mega Drive / Genesis', 'MD', '#1a1a1a', 'megadrive,genesis,segagenesis,segamegadrive,segamegadrivegenesis'],
  ['Sega Saturn', 'SAT', '#5a6b8c', 'saturn,segasaturn'],
  ['Dreamcast', 'DC', '#e8590c', 'dreamcast,segadreamcast'],
  ['Game Gear', 'GG', '#2b2b2b', 'gamegear,segagamegear'],
  // Otras
  ['PC', 'PC', '#546e7a', 'pc,windows,microsoftwindows,pcmicrosoftwindows,mac,linux'],
  ['Atari 2600', 'A2600', '#8d5524', 'atari2600'],
  ['Neo Geo', 'NEO', '#b8860b', 'neogeo,neogeoaes,neogeomvs'],
];

export const CONDITIONS = [
  ['sealed', 'Nuevo / sellado'],
  ['cib', 'Completo (caja + manual)'],
  ['box', 'Con caja, sin manual'],
  ['loose', 'Solo disco / cartucho'],
  ['digital-code', 'Código / otro'],
];
export const REGIONS = [
  ['NTSC-U', 'NTSC-U (América)'],
  ['NTSC-J', 'NTSC-J (Japón)'],
  ['PAL', 'PAL (Europa)'],
  ['FREE', 'Sin región'],
  ['OTHER', 'Otra'],
];
export const STORES = [
  'Steam', 'PlayStation Store', 'Xbox / Microsoft Store', 'Nintendo eShop', 'GOG', 'Epic Games',
  'Game Pass', 'PS Plus', 'Humble', 'itch.io', 'Ubisoft', 'EA App',
];
export const SORTS = [
  ['platform', 'Plataforma'],
  ['title', 'Título A–Z'],
  ['year', 'Año'],
  ['added', 'Recientes'],
];
