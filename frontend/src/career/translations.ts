export type CareerLanguage = "my" | "en";

const en = {
  eyebrow: "YOUR NEXT STEP STARTS HERE", title: "Small steps.", subtitle: "A confident first interview.",
  intro: "Get ready for your first internship. Learn step by step, from preparing your CV to answering interview questions.",
  all: "All guides", cv: "CV & applications", interview: "Interview skills", day: "Interview day", count: "guides",
  complete: "COMPLETED", practiceQuiz: "Practice + Quiz", read: "Read guide", checklistTitle: "Your interview-day checklist",
  checklistIntro: "Review the essentials before your interview.", openChecklist: "Open checklist →",
  sessionNote: "Practice notes and guide completion last while this page stays open. Your checklist is shared with Home and kept for this browser tab.",
  modeOn: "Your checklist is ready below. Switch off to hide it without clearing your checks.",
  modeOff: "Switch on to show your interview checklist here.",
  close: "Close guide", practical: "CAREER PREPARATION · PRACTICAL GUIDE", before: "BEFORE YOUR INTERVIEW",
  sources: "Sources and further reading", newTab: " (opens in a new tab)",
  sourceNote: "These guides draw on the linked guidance. Examples and exercises were written separately for learning.",
  example: "Example answer in English", practice: "Try it yourself", draft: "Your draft / practice notes", placeholder: "Write your notes here…",
  draftNote: "Notes are kept only while this page stays open and are lost on reload. Your writing is not automatically assessed.",
  review: "Review your answer", quiz: "One scenario — Quiz", quizIntro: "Answer this question and read the explanation. You can try again if you get it wrong.",
  check: "Check answer", correct: "✓ Correct", retry: "Think it through again", practiceReminder: "Complete the practice exercise too before marking this guide complete.",
  markComplete: "Mark guide complete ✓", quizNote: "This quiz checks the guide’s main ideas. It does not measure your overall interview readiness.",
  checklist: ["I have read about the company and reviewed the job description.", "I have reviewed my CV and projects.", "I have practised my introduction and one experience aloud.", "I have checked the interview time, location or meeting link.", "I have prepared questions to ask."],
};
type Copy = { [K in keyof typeof en]: typeof en[K] };
const my: Copy = {
  eyebrow: en.eyebrow, title: en.title, subtitle: en.subtitle,
  intro: "ပထမဆုံး internship အတွက် အဆင်သင့်ဖြစ်အောင် ပြင်ဆင်ကြမယ်။ CV ရေးနည်းကနေ အင်တာဗျူးဖြေဆိုနည်းအထိ တစ်ဆင့်ချင်း လေ့လာပါ။",
  all: en.all, cv: en.cv, interview: en.interview, day: en.day, count: en.count,
  complete: en.complete, practiceQuiz: "လေ့ကျင့်ခန်း + Quiz", read: en.read, checklistTitle: en.checklistTitle,
  checklistIntro: "မမေ့သင့်တဲ့အချက်တွေကို အင်တာဗျူးမတိုင်ခင် ပြန်စစ်ပါ။", openChecklist: en.openChecklist,
  sessionNote: "လေ့ကျင့်ရေးမှတ်စုနဲ့ သင်ခန်းစာပြီးဆုံးမှုတွေကို ဒီစာမျက်နှာဖွင့်ထားစဉ်သာ မှတ်သားထားပါတယ်။ Checklist ကိုတော့ Home နဲ့ ချိတ်ဆက်ထားပြီး ဒီ browser tab အတွက် သိမ်းထားပါတယ်။",
  modeOn: "အောက်မှာ checklist ကို စစ်နိုင်ပါတယ်။ ပိတ်ထားလည်း အမှန်ခြစ်ထားတာတွေ မပျောက်ပါဘူး။",
  modeOff: "ဖွင့်လိုက်ရင် ဒီနေရာမှာ အင်တာဗျူးအတွက် checklist ပေါ်လာပါမယ်။",
  close: en.close, practical: en.practical, before: en.before,
  sources: "ရင်းမြစ်နှင့် ထပ်မံဖတ်ရှုရန်", newTab: " (tab အသစ်မှာ ဖွင့်ပါမယ်)",
  sourceNote: "အထက်ပါလမ်းညွှန်ချက်တွေကို အခြေခံပြီး ရှင်းပြထားပါတယ်။ နမူနာနဲ့ လေ့ကျင့်ခန်းတွေကို သင်ယူရန် သီးခြားရေးသားထားပါတယ်။",
  example: en.example, practice: en.practice, draft: "သင့်မူကြမ်း / လေ့ကျင့်မှုမှတ်စု", placeholder: "ဒီနေရာမှာ ရေးနိုင်ပါတယ်…",
  draftNote: "ဒီစာမျက်နှာကို ဖွင့်ထားစဉ်အတွင်းသာ မှတ်သားထားပါတယ်။ စာမျက်နှာကို ပြန်တင်ရင် ပျောက်သွားပါမယ်။ စာသားကို အလိုအလျောက်အကဲဖြတ်မပေးပါ။",
  review: "ကိုယ့်အဖြေကို ပြန်စစ်ရန်", quiz: "လက်တွေ့အခြေအနေတစ်ခု — Quiz", quizIntro: "ဒီမေးခွန်းတစ်ပုဒ်ကို ဖြေပြီး အဖြေရှင်းလင်းချက်ကို ဖတ်ပါ။ မှားရင် ပြန်စမ်းနိုင်ပါတယ်။",
  check: en.check, correct: "✓ မှန်ပါတယ်", retry: "ပြန်စဉ်းစားကြည့်ပါ", practiceReminder: "ကိုယ်တိုင်လေ့ကျင့်ခန်းကိုလည်း လုပ်ပြီးမှ ပြီးဆုံးကြောင်း မှတ်ပါ။",
  markComplete: en.markComplete, quizNote: "Quiz က ဒီသင်ခန်းစာရဲ့ အဓိကအချက်တွေကို နားလည်မှုစစ်ဖို့ပါ။ အင်တာဗျူးအတွက် အပြည့်အဝအသင့်ဖြစ်မှုကို မတိုင်းတာပါ။",
  checklist: ["ကုမ္ပဏီအကြောင်းနဲ့ အလုပ်ကြော်ငြာကို ဖတ်ပြီးပြီ။", "CV နဲ့ ကိုယ်လုပ်ဖူးတဲ့ project တွေကို ပြန်ကြည့်ပြီးပြီ။", "မိတ်ဆက်စကားနဲ့ အတွေ့အကြုံတစ်ခုကို အသံထွက်လေ့ကျင့်ပြီးပြီ။", "အင်တာဗျူးအချိန်၊ နေရာ သို့မဟုတ် meeting link ကို စစ်ပြီးပြီ။", "မေးချင်တဲ့မေးခွန်းတွေ ပြင်ထားပြီးပြီ။"],
};
export const careerCopy = { my, en };
