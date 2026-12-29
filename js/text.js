// Small text helpers shared by the game and the room server.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const randomText = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => LETTERS[b % LETTERS.length]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
export const cleanName = s => (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim().slice(0, 14);
