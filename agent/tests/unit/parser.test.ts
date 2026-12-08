import { parseSettingCmd } from "../../src/settingcmd";
const accs = [{ id: "1004@S", name: "raju", login: "1004" }];
const norm = (t: string) => " " + t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s.\-]/gu, " ").replace(/\s+/g, " ").trim() + " ";
const cases: Array<[string, string | null, string?]> = [
  // naye
  ["meri settings kya hain", "show:all"], ["kaun se alert chalu hain", "show:alert"], ["floating ki had kitni hai", "show:had"],
  ["alert ki awaaz badlo", "alertVoice:next"], ["doosri awaaz lagao", "alertVoice:next"], ["apne aap wali awaaz karo", "alertVoice:auto"],
  ["Rahul ki awaaz bhool jao", "speakerRemove:Rahul"], ["list se Amit Kumar ki pehchaan hata do", "speakerRemove:Amit Kumar"],
  ["mic band karo", "listen:off"], ["sunna chalu karo", "listen:on"], ["mat suno", "listen:off"],
  ["1004 ki alag had hata do", "floatLimitReset:", "1004@S"], ["raju ki apni had hatao", "floatLimitReset:", "1004@S"],
  ["account 1004 ka naam hatao", "accountNameRemove:", "1004"], ["magic 778101 ka naam hata do", "magicNameRemove:", "778101"],
  ["NEW CYCLE shabd jodo", "keywordAdd:NEW CYCLE"], ["khaas shabd STOP hatao", "keywordRemove:STOP"],
  ["ek hi error 5 minute mein ek baar batao", "errRepeatSec:300"], ["ek saath 5 trade par ek alert do", "burstGroup:5"],
  // purane (na badlein)
  ["floating ki had 300 kar do", "floatLimit:300"], ["trade lagne ka alert band karo", "alertTradeOpen:off"],
  ["dheere bolo", "voiceRate:dheere"], ["awaaz band karo", "mode:notify"], ["saare alert chalu karo", "allAlerts:on"],
  ["account 1004 ka naam Raju rakho", "accountName:Raju"], ["awaaz lock chalu karo", "voiceLock:on"],
  ["data ruka 5 minute par alert", "silentMin:5"], ["cycle ka alert mat bhejo", "alertCycle:off"],
  // galat na pakde
  ["gold kitna hai", null], ["aaj kitni trade hui", null], ["khabar sunao", null], ["floating kitni hai", null], ["mujhe suno ek baat", null],
];
let bad = 0;
for (const [t, want, acc] of cases) {
  const r = parseSettingCmd(norm(t), accs, t);
  const got = r ? `${r.key}:${r.value ?? ""}` : null;
  const okv = got === want && (!acc || r?.account === acc);
  if (!okv) bad++;
  console.log((okv ? "PASS " : "FAIL ") + t + "  ->  " + got + (r?.account ? " [" + r.account + "]" : ""));
}
console.log(bad ? `\n${bad} FAIL` : "\nSAB PASS");
