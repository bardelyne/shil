# Shil! شيل!

**[Play it here](https://bardelyne.github.io/shil/)**

A card game for 2 to 6 players that runs in the browser. Play against bots, or open a room and send your friends the link. In Arabic and English.

![The table while a player is handed the whole pile](docs/table.jpg)

Empty your cards. Whoever is left holding them is the Carrier (الشيّال). Lose three rounds and you lose the match.

## How to play

- Everyone gets 3 cards face down, 3 face up on top of them, and 3 in hand. You can trade between your hand and your face-up cards before the start.
- Once everyone is ready, the lowest number in hand is thrown down first. If several players hold it, the fastest to throw it starts.
- Play a card equal to or higher than the pile. Cards with the same number can go down together.
- After you play, draw back up to 3 from the stock. You can do it any time until you play again, and nothing reminds you. Throwing another card without having drawn costs you 3 cards and ends your turn.
- If nothing fits, you take the whole pile.
- After your hand, play your face-up cards, then your face-down cards blind.
- Four equal cards in a row burn the pile, and whoever played the fourth goes again.

| Card | | What it does |
| --- | --- | --- |
| 0 | صفر | Goes on anything. The pile drops to 0. |
| 5 | أو أقل | The next player must answer with 5 or less. |
| 6 | تخطّي | Goes on 6 or lower. Skips the next player. Each extra 6 skips one more, the thrower too when it comes round. |
| 7 | عكس | Goes on 7 or lower. Reverses direction. Each extra 7 reverses it again. Just a 7 with two players. |
| 8 | حرق | Goes on 8 or lower. Burns the pile and you play again. |
| 9 | شفاف | Goes on 9 or lower. The next player answers the card under it. It counts as 9 when it is alone, on another 9, or brought up by Top-bottom. |
| Shil! | شيل! | Pick a player to take the whole pile. A player who already got out can be brought back this way; everyone who got out after them moves up a place. If it is used on you, you can answer with your own and pick someone else. |
| Top-bottom | فوق تحت | Goes on anything. The bottom card of the pile comes to the top. |

The deck has 64 cards: four copies of each of the 16 cards.

## Run it

There is nothing to install or build. Serve the folder with any web server:

```
python -m http.server 8000
```

Then open http://localhost:8000. The tests are at http://localhost:8000/tests/.

After changing a script or `style.css`, run `python stamp.py`. It updates the version stamps in `index.html`, so browsers fetch the new files instead of saved ones.

## Online rooms

A small server in `server/` runs the rooms on [Cloudflare Workers](https://developers.cloudflare.com/durable-objects/). It shuffles, deals and checks every move, and sends each player only their own hand and what is face up on the table, so nobody can find other cards by inspecting the page. If a player drops out, a bot plays for them until they come back. Their browser remembers the seat, so the homepage offers a button back into the game. An empty room is deleted after 10 minutes.

To run your own, connect this repository to a Worker in the Cloudflare dashboard with `server` as the root directory, or run `npx wrangler deploy` in that folder. Then put its address in `js/net.js` and your site's address in `server/worker.js`.

## Code

- `js/engine.js`: the rules, with no screen or network code
- `js/bot.js`: computer players, which see only what a player in their seat would see
- `js/host.js`: runs a match for solo games and online rooms
- `js/net.js`: connects the page to an online room
- `server/room.js`: an online room; `server/worker.js` runs it on Cloudflare
- `js/ui.js`, `js/fx.js`: the table, the animations and the fire
- `js/home.js`: the moving home page; `js/drag.js`: dragging cards

## Credits

Inspired by the card game [Wjh Alnhs (وجه النحس)](https://wjhalnhs.com/). This is an unofficial fan project and is not connected to its makers. The name, art, text and code here are its own. The art was made with Gemini.
