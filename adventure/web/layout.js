// East is right and south is down. A dot leaves the cell empty.
// The surface and entrance sit above the Hall of Mists. Bedquilt and the
// deeper branches fan out to the west; the two mazes sit below the Long Hall.
// Compass corridors set the main axes; magic shortcuts don't set bearings.
globalThis.CaveAtlasLayout = (() => {
  'use strict';

  const rows = `
      .   .   . 126   .   .   .   .   .   .   .   .   .   .   .   .   .   .   .   .
      .   .   . 125 127   .   .   .   .   .   .   .   .   .   .   .   .   .   .   .
      . 123 124   .   .   .   .   .   .   .   .   .   .   .   .   .   .   .   .   .
    122   . 128   .   .  99 100 101 110 102   .   .   .   .   .   .   .   .   .   .
      .   . 129 130 113  73  98  71   . 103 104 105   .   .   .   .   .   2   1   3
      . 117   . 118 109  72  97  70   .   . 106 108   .   .   .   .   .   6   4  79
      .  91  95   .  69   .   . 111   .  39  36   .  37  38   .   .   .   5   7   .
      .   .  94   .  68  23  67  66  65  64  35  33  34   .   .   .   .   .   8   .
      .   .  92  93 119  25  24  77  96  63   .  28  16  14  13  12  11  10   9   .
      .   .   .  88  26 120  78  75  74  62  30  19  32   .   .  20   .   .   .   .
      .   .   .   .  90  31 121  76  61  60  41  27  17  15  22 114   .   .   . 115
      .   .   .   .   .  89 136 139 133   .  59  40  29  18  85  83  84   . 116   .
      .   .   .   .   .   . 138 107 137  80  42  43  82  56  55  57   .   .   .   .
      .   .   .   .   .   . 132 131 134   .  81  21  44  49  50   .  58   .   .   .
      .   .   .   .   .   .   . 135 112   .  87  45  46   .  51  52   .   .   .   .
      .   .   .   .   .   .   .   . 140   .   .  47  48   .  53  86   .   .   .   .
      .   .   .   .   .   .   .   .   .   .   .   .   .   .  54   .   .   .   .   .`;

  const cells = [];
  rows.trim().split('\n').forEach((row, y) => {
    row.trim().split(/\s+/).forEach((id, x) => {
      if (id !== '.') cells[Number(id)] = Object.freeze({x, y});
    });
  });
  return Object.freeze({cell: id => Number.isInteger(id) ? cells[id] : undefined});
})();
