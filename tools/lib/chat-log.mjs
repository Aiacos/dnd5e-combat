/**
 * Core#524: reading a chat log from a client's page, for the `chat-follows-damage` scenarios. `CHAT_LOG` is put in front of the code a
 * page runs (the GM's `run-script`, or `ctx.asPlayer`).
 */
export const CHAT_LOG = `const pause = ms => new Promise(r => setTimeout(r, ms));
  const app = () => args.popout ? ui.chat.popout : ui.chat;
  const log = () => app()?.element?.querySelector(".chat-scroll");
  const left = () => { const l = log(); return l ? Math.round(l.scrollHeight - l.clientHeight - l.scrollTop) : null; };
  // What the reader sees: the first message of the view, and where it is.
  const reading = () => {
    const l = log(), v = l.getBoundingClientRect();
    const li = [...l.querySelectorAll(".chat-log > .message")].find(m => m.getBoundingClientRect().bottom > v.top + 5);
    return { id: li?.dataset.messageId ?? null, y: li ? Math.round(li.getBoundingClientRect().top - v.top) : null, left: left() };
  };`;

/** The chat tab shown. */
export const SHOW_LOG = `if ( !ui.sidebar.expanded ) ui.sidebar.toggleExpanded(true);
  ui.sidebar.changeTab("chat", "primary");
  await pause(1000);
  return { view: log()?.clientHeight ?? 0, total: log()?.scrollHeight ?? 0 };`;

/** Filler messages so that the log scrolls; gives their ids. */
export const FILL = `const made = await ChatMessage.implementation.create(Array.from({ length: 14 }, (_, i) => ({ content: "<p>DAS filler " + i + "</p><p>.</p><p>.</p>" })));
  await pause(1500);
  return made.map(m => m.id);`;

export const EMPTY = `await ChatMessage.implementation.deleteDocuments(args.ids.filter(i => game.messages.has(i))); return true;`;

/** To the bottom, then the distance to it sampled until `WATCHED`. */
export const WATCH_BOTTOM = `await app().scrollBottom(); await pause(500);
  const w = globalThis.dasLog = { samples: [], start: left(), t0: performance.now() };
  w.timer = setInterval(() => { const l = log(); w.samples.push([Math.round(performance.now() - w.t0), l.scrollHeight, left()]); }, 60);
  return true;`;

/** Scrolled up to read; what is in view. */
export const SCROLL_UP = `await app().scrollBottom(); await pause(500);
  log().scrollTop -= 400;
  await pause(800);
  return reading();`;

/** After `WATCH_BOTTOM` or `SCROLL_UP`, for the action whose use card is `args.m`. */
export const WATCHED = `const w = globalThis.dasLog; if ( w ) { clearInterval(w.timer); delete globalThis.dasLog; }
  const card = log().querySelector('[data-message-id="' + args.m + '"]');
  const r = card?.getBoundingClientRect(), v = log().getBoundingClientRect();
  // One line per change of height or distance: the story of the card.
  const story = (w?.samples ?? []).filter((s, i, a) => !i || (s[1] !== a[i - 1][1]) || (s[2] !== a[i - 1][2]));
  const types = game.messages.contents.filter(m => (m.id === args.m) || (m._source.system?.origin === args.m)).map(m => m.type);
  return { start: w?.start, end: left(), hiddenBelow: r ? Math.max(0, Math.round(r.bottom - v.bottom)) : null,
    author: game.messages.get(args.m).author?.name, me: game.user.name, types, story, ...reading() };`;

/** The reader's message stayed where it was. */
export const unmoved = (before, after) => !!before?.id && (after?.id === before.id) && (Math.abs(after.y - before.y) <= 2);
