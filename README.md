# Klondike

The solitaire most people just call Solitaire, with fair advice at your side. It never peeks at the face-down cards. Play it yourself, or watch it play deal after deal.

1. Go here: https://bracketdash.github.io/klondike/
2. Drag a card, or tap it and then where it goes. Tap it twice to send it to the best place it can go. Tap the stock to turn cards. Cards go home by themselves once nothing else could need them, and all the rest do once every card is face up.
3. The blue button makes the best move it can find, which is also marked on the cards. The line under them says how often it won when it tried playing on from there. Turn off **Show hints** to play without any advice.
4. Tap **Auto** to watch it play. The arrow at the top right makes it go faster. Turn on **Auto deals another** and it keeps going, and keeps count of how many it has won.
5. Turn 1 card at a time, or 3 for a harder game.
6. **Only deals that can be won** skips deals where it can't find a way to win even with every card face up. Deals have numbers: type one into **Deal number** to play it again or give it to a friend.

Your game is saved in your browser.

## How it works

The advice only uses what you could know. Cards you haven't seen are dealt out again at random, and each choice is played to the end, quickly, a few thousand times in a quarter of a second. The choice that wins the most is the one it shows. Cards it has seen go by in the stock it remembers, so later on it can say which one it's heading for.

It's good odds, not a promise. In a few hundred games it won about 57% of all deals turning one card, and about 41% turning three. With only deals that can be won, that's about 78% and 53%.

A deal counts as one that can be won when quick play with every card face up finds a way within 120 tries. That's proof there's a way, not proof that you could see it. It also skips a few that could be won but are hard to find.

You can go through the stock as often as you like, and take a card back from home if it helps. The advice never suggests that last one.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the Auto button, the help window and the light / dark / system switch. Its utils plugin saves the game. Both load from jsDelivr, and the switch for how fast the cards move comes from [Hatchlings](https://github.com/bracketdash/hatchlings). The rest of the folder is the page, `app.js` (the page's code), `klondike.js` (the rules and the advice) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm test` (there's nothing to install). `tests/klondike.test.js` checks the moves against the rules written out plainly, that the advice stays the same when the unseen cards are swapped, and that it wins its share of deals. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one.
