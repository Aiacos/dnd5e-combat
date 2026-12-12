# Test fixtures

`srd-spells.json` holds the descriptions and a reduced view of the data (activities, effects) of a few spells of the System
Reference Document 5.2, as the dnd5e system ships them (`packs/_source/spells24`). They feed the tests of the text reader
(`tests/spell-text.test.mjs`, `tests/text-normalize.test.mjs`).

`srd-statblocks.mjs` holds creature stat blocks written out as text for the stat-block reader (`tests/statblock.test.mjs`): SRD 5.2
creatures in the 2024 layout and SRD 5.1 creatures in the 2014 layout, plus invented ones (the "Cinder Hound", the French "Loup de braise").

This work also includes material from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, available at
https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0
International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC, available at
https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License,
available at https://creativecommons.org/licenses/by/4.0/legalcode.

Every other text in the tests (the "Ember Lash" spell, the "Cinder Ring", the French "Fouet de braise"…) is invented for them.
Nothing here comes from a book that is not under an open licence, and nothing must.

`open-spells.json` holds 40 spells taken from the Open5e API (https://api.open5e.com/v2/spells/), ten from each of these
documents, all under the Creative Commons Attribution 4.0 International License
(https://creativecommons.org/licenses/by/4.0/legalcode):

- System Reference Document 5.2 and System Reference Document 5.1 by Wizards of the Coast LLC, available at
  https://www.dndbeyond.com/srd;
- Adventurer's Guide (Level Up Advanced 5th Edition) by EN Publishing;
- Spells That Don't Suck by Somanyrobots.

They feed `tests/text-web-shapes.test.mjs`, which lays each spell out the way web pages print them and checks what the reader
reads against the fields the source gives. Only the fields the test uses were kept; the texts are unchanged.
