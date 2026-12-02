export interface PlainRule {
  id: string;
  title: string;
  keywords: string;
  answer: string;
  how: readonly string[];
  watch: string;
  cite: string;
  tool?: 'split' | 'legal';
}

export const PLAIN_RULES: readonly PlainRule[] = [
  {
    id: 'three-clocks',
    title: 'The three clocks: 11, 14, and 70',
    keywords: 'daily shift cycle 60/7 70/8 rolling hours reset window',
    answer: 'The 11 is how long you can drive, the 14 is the window you can drive in, and the 70 is how much on-duty time you can rack up in 8 days before you have to stop driving.',
    how: [
      'After 10 hours off in a row, your 14-hour window starts when you come on duty. You get up to 11 hours of driving inside that window. Fueling and loading use the window and count toward your cycle.',
      'The 70-hour cycle counts driving and other on-duty time over 8 days when your carrier runs trucks every day of the week. If your carrier does not, the limit is 60 hours in 7 days.',
    ],
    watch: 'A regular break does not stop the 14-hour clock. You may still do other work when your 14 or 70 is up, but you can’t keep driving.',
    cite: '49 CFR § 395.3(a)–(b)',
  },
  {
    id: 'break',
    title: 'The 30-minute break',
    keywords: 'half hour 30 min 8 hours cumulative lunch fuel fueling dock pause',
    answer: 'After 8 hours of driving since your last qualifying break, take 30 minutes in a row without driving before you drive again.',
    how: [
      'Off duty, sleeper berth, and on duty without driving all count. You can mix those statuses as long as the 30 minutes are continuous.',
      'The driving hours add up across stops, so a few short stops do not start the 8-hour count over. Drivers who qualify for a short-haul exception under § 395.1(e) are exempt from this break rule.',
    ],
    watch: 'The 8 hours are wheel time. The 30-minute break does not extend your 14-hour window.',
    cite: '49 CFR § 395.3(a)(3)(ii)',
  },
  {
    id: 'split-sleeper',
    title: 'Split sleeper: 8/2 and 7/3',
    keywords: 'split sleeper berth rest pair bunk 8 and 2 7 and 3 pause the 14',
    answer: 'You can meet the 10-hour rest requirement in two qualifying breaks. When they pair, both are left out of the 14-hour window.',
    how: [
      'Take at least 7 hours straight in the sleeper and another break of at least 2 hours straight off duty, in the sleeper, or a mix. Together they must add up to at least 10 hours. Either break can come first.',
      'Once the pair qualifies, count the 11 and the 14 from the end of the first break, leaving the qualifying rest out of the 14. The driving around each break still has to fit the 11- and 14-hour limits.',
    ],
    watch: 'Seven in the sleeper and two off add up to only nine. Plan for the full pair before counting on split credit.',
    cite: '49 CFR § 395.1(g)(1)(i)(E), (ii)–(iii)',
    tool: 'split',
  },
  {
    id: 'adverse',
    title: 'Adverse driving conditions',
    keywords: 'weather snow ice sleet fog crash accident traffic road closure unexpected detour',
    answer: 'Unexpected weather, road, or traffic conditions can give you up to 2 more hours of driving time and up to 2 more hours in the driving window.',
    how: [
      'Use only the extra time you need to finish the run or reach a safe place for you, the truck, and the load. The exception applies when the conditions keep you from doing that safely within your normal daily limits.',
      'The conditions must be ones you didn’t know about and couldn’t reasonably know about before starting your duty day or driving after a qualifying rest. The same test applies to what your carrier knew or could reasonably know right before dispatch.',
    ],
    watch: 'A backup the carrier already knew about before dispatch doesn’t qualify. The break rule and your 60- or 70-hour cycle still apply.',
    cite: '49 CFR §§ 395.1(b)(1), 395.2',
    tool: 'legal',
  },
  {
    id: 'personal-conveyance',
    title: 'Personal conveyance',
    keywords: 'PC personal use bobtail loaded empty laden unladen restaurant parking reposition',
    answer: 'Personal conveyance (PC) is an off-duty move. You must be relieved of work and the move must serve no business purpose for your carrier, shipper, or receiver.',
    how: [
      'FMCSA guidance looks at why you’re moving. A trip from a truck stop to a restaurant can qualify, even with a load, if your carrier allows it. Carrier policy can put tighter limits on PC.',
      'If you have to leave a shipper or receiver to get your required rest, FMCSA guidance allows a move to the first reasonably available safe place to park. Leave enough time to get the required rest.',
    ],
    watch: 'Driving toward your next pickup to get a head start is work, even if the truck is empty.',
    cite: '49 CFR §§ 395.8, 395.28(a)(1)(i) · FMCSA personal conveyance guidance',
    tool: 'legal',
  },
  {
    id: 'yard-move',
    title: 'Yard move',
    keywords: 'YM shunt yard jockey dock reposition gate private property terminal public road',
    answer: 'A qualifying yard move goes on the log as on duty, not driving. Think of moving the truck from a parking spot to a dock inside a restricted yard.',
    how: [
      'FMCSA guidance treats moves within the confines of a yard as on-duty work. The time counts toward your cycle and does not stop your 14-hour window. If your carrier enables yard moves on your ELD, turn the category on at the start of the move and off when it ends.',
    ],
    watch: 'A road open to public traffic is outside the yard-move category, even if you’re only going a short distance.',
    cite: '49 CFR §§ 395.2, 395.28(a)(1)(ii) · FMCSA yard-move guidance',
    tool: 'legal',
  },
  {
    id: 'restart',
    title: 'The 34-hour restart',
    keywords: '34 reset weekly cycle 70/8 60/7 recap hours coming back',
    answer: 'Take 34 hours off in a row and you can start a fresh 70-hour cycle, or a fresh 60-hour cycle if that’s the one you run.',
    how: [
      'You can spend the 34 off duty, in the sleeper, or in a continuous mix of both. Taking a restart is optional, and there is no federal limit on how often you use it.',
      'The restart clears the old hours from your cycle total. The same rest also satisfies the daily 10-hour break. When you come back on duty, the usual 11, 14, and 30-minute break rules still apply.',
    ],
    watch: 'A 10-hour break can give you a fresh shift. It takes a full 34 in a row to restart the cycle.',
    cite: '49 CFR § 395.3(a), (c)(1)–(2)',
  },
  {
    id: 'short-haul',
    title: 'Short-haul: the 150 air-mile exception',
    keywords: '150 air mile CDL local radius as the crow flies terminal timecard RODS log ELD',
    answer: 'If you work within 150 air miles of your normal reporting location and return there and get released from duty within 14 hours, you may qualify to use carrier time records in place of a daily duty-status log.',
    how: [
      'Measure the radius straight from your normal reporting location. The 14 hours run from when you come on duty to when you’re released. You need 10 hours off in a row between shifts, and your carrier must keep the required time records for six months.',
      'The 11-hour driving limit and your cycle still apply. If you stop meeting the short-haul conditions, the regular rules apply and you must make a duty-status log for the whole day.',
    ],
    watch: 'Getting back before hour 14 is only part of it. You also have to be released from duty by then.',
    cite: '49 CFR §§ 395.1(e)(1), 395.3(a)–(b), 395.8',
  },
  {
    id: 'move-during-rest',
    title: 'Can I move the truck during my 10?',
    keywords: 'interrupt interrupted restart 10 hour break off duty parking PC YM rest shutdown',
    answer: 'A qualifying personal conveyance move can count as off duty during your 10. An on-duty move breaks the run of 10 straight hours.',
    how: [
      'FMCSA guidance lets you combine personal conveyance with other off-duty time. If you move the truck for work, even just to a dock as a yard move, that’s on duty. For a straight 10, start counting again when you go back off duty or into the sleeper.',
    ],
    watch: 'Moving the truck briefly during a sleeper period ends that stretch of sleeper time. A split still needs its uninterrupted sleeper leg, even if the move itself qualifies as off duty.',
    cite: '49 CFR §§ 395.3(a)(1), 395.1(g)(1) · FMCSA personal conveyance guidance',
  },
  {
    id: 'teams',
    title: 'Sleeper berth for teams',
    keywords: 'team driving co-driver codriver passenger seat ride bunk moving truck 7/3 8/2',
    answer: 'Each driver tracks their own rest. A qualifying sleeper berth counts while your teammate drives.',
    how: [
      'You can use the same two-break split as a solo driver. There’s also a way to get a continuous 10 on a moving truck: pair at least 7 straight hours in the sleeper with up to 3 hours riding in the passenger seat on the highway, immediately before or after the sleeper time. Together they must reach at least 10 straight hours.',
    ],
    watch: 'Driving or doing other work between the two periods breaks the pairing. Passenger-seat time alone can’t replace the sleeper leg.',
    cite: '49 CFR §§ 395.1(g)(1)(i)(D)–(E), 395.1(g)(1)(ii), 395.2',
  },
];
