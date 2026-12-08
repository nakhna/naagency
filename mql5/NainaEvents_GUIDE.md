# NainaEvents.mqh — EA khud Naina ko bataye

**Kya hai:** ek chhoti MQL5 file. EA isse har faisla (trade kholi/kaati, koi hissa kyun nahi chala, chetavni) ek line mein likh deta hai. Naina Reporter use turant Naina tak pahunchata hai. Phir client poochhe "cycle 49 mein Partial kyun nahi chala?" to Naina andaza nahi lagati, EA ki apni baat batati hai.

## Lagana (3 kadam)
1. `NainaEvents.mqh` ko VPS par `MQL5\Include\` folder mein rakhein.
2. EA ke upar likhein: `#include <NainaEvents.mqh>`
3. `OnInit()` mein likhein: `NainaInit(MagicNumber);`

## Ghatna likhna
```
NainaEvent(kind, text, cycle, fields);
```
| Hissa | Matlab | Misal |
|---|---|---|
| kind | ghatna ki kism | `open`, `close`, `skip`, `decision`, `warn`, `info` |
| text | kya hua aur kyun (Hinglish chalega) | `"Partial nahi chala kyunki Cross aur Solo OFF the"` |
| cycle | cycle number (na ho to -1) | `49` |
| fields | us waqt ki zaroori halat, `Naam=Value;` | `"Partial=OFF;Cross=OFF"` |

Misal:
```
NainaEvent("close", "Chakki ne Buy 30 kaati, cycle target poora", 49, "Partial=OFF;Cross=OFF;Solo=OFF");
NainaEvent("skip",  "Partial nahi chala kyunki Cross aur Solo OFF the", 49);
NainaEvent("warn",  "Spread 80 se upar — nayi entry roki");
```

## Dhyan rahe
- Strategy Tester / optimization mein kuch nahi likha jaata.
- Files `MQL5\Files\Naina\` mein bante hain; 7 din se purani apne aap hat jaati hain.
- Reporter v34 ya naya chahiye.
- Ek ghatna = ek line. Har tick par mat likhiye, sirf faisle par (din mein kuch sau tak theek hai).
