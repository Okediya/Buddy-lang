// Scripted multi-turn development checks. They score content and continuity,
// not fluency. Each scene starts in a new chat, with no network.
export const scenes = [
  [
    'What is a loop?',
    ['Okay, got it now', /glad|sense|great|got it|nice|good/i],
    ['Can I see it in action though?', /repeat|loop|three|twice|times/i],
    ['Let me see the program for that', /^app "Squares"/],
    ['Wait, what were we talking about?', /loop/i],
  ],
  [
    'Explain gravity',
    ['That makes a bit more sense', /glad|great|sense|nice|good/i],
    ['Can you give me a situation from everyday life?', /fall|drop|ball|jump/i],
    ['Got a different example?', /fall|drop|ball|jump|orbit|pull/i],
    ['Thanks a lot for that', /welcome|sure|anytime|glad/i],
    ['What was the topic we were on?', /gravity/i],
  ],
  [
    'Can we talk for a minute?',
    ['Honestly it has been such a long day', /day|rest|tired|drain|lot|weigh|rough/i],
    ['Mostly my workload', /work|plan|listen|job|deadline/i],
    ['I just need to get this off my chest', /listen|happened|go ahead|here/i],
    ['My manager keeps giving me more to do', /manager|work|piling|tasks|pressure|more/i],
  ],
  [
    'Hi there',
    ['Guess what, I just landed a job!', /congrats|congratulations|exciting|great news/i],
    ['Excited but also pretty nervous', /both|nervous|new|excited|first/i],
    ['Any advice for the first day?', /ask|write|notes|learn|team/i],
  ],
  [
    'Tell me what training means',
    ['Sorry, I was actually asking about inference', /model.*learned|model.*trained/i],
    ['Show me how someone would use it', /picture|photo|new|image|trained|answer|spam/i],
    ['Could we go back to the earlier topic?', /training.*(practice|guess|weights|learn)/i],
  ],
  [
    'Who is Usain Bolt?',
    ['Thanks, that helps a lot', /welcome|anytime|glad/i],
    ['Where was he born again?', /Jamaica/i],
    ['And what about Serena Williams?', /Michigan|Saginaw/i],
    ['How old is she now?', /years old/i],
  ],
  [
    'What is the capital of Brazil?',
    ['And for Kenya?', /Nairobi/i],
    ['And Japan?', /Tokyo/i],
    ['What currency do people use there?', /yen|JPY/i],
    ['What about Ghana then?', /cedi|GHS/i],
  ],
  [
    'What is the chemical symbol for iron?',
    ['How about oxygen instead?', /\bO\b/],
    ['How many protons does that have?', /8 protons/i],
    ['And hydrogen?', /one proton|1 proton/i],
  ],
  [
    'I want to learn how to code',
    ['Yeah, that sounds good', /counter|button|count|one step/i],
    ['How do I run this?', /playground|press run|paste|open.*buddy/i],
    ['I meant a loop, sorry', /repeat/i],
  ],
  [
    'Explain AI',
    ['No sorry, can we change the subject?', /instead|talk about|topic|mind|sure/i],
    ['Can you remind me what we are discussing?', /haven.t|new topic|nothing|not picked|choose|pick/i],
  ],
]
