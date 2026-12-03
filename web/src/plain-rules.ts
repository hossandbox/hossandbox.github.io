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
      'If your carrier runs trucks every day of the week and assigns you to the 70-hour cycle, it counts driving and other on-duty time over 8 days. If your carrier does not run trucks every day, the limit is 60 hours in 7 days.',
    ],
    watch: 'A regular break does not stop the 14-hour clock. You may still do other work when your 14 or 70 is up, but you can’t keep driving.',
    cite: '49 CFR § 395.3(a)–(b)',
  },
  {
    id: 'on-duty',
    title: 'What counts as on-duty time?',
    keywords: 'pretrip posttrip inspection ready for work second job part time timecard maintenance',
    answer: 'You’re on duty from when you start work or have to be ready for work until you’re relieved of all work responsibilities. Driving counts, and so does work away from the wheel.',
    how: [
      'Time at a plant, terminal, or other facility waiting for dispatch counts unless the carrier relieves you. So do inspections, fueling, servicing or repairing the truck, getting help for a breakdown, loading or unloading, watching the truck or load as part of the job, and handling shipment paperwork. Time in or on the truck counts as on-duty time too, unless you’re resting in or on it while it’s parked, resting in the sleeper berth, or riding up to 3 hours in the passenger seat of a moving property-carrying vehicle immediately before or after at least 7 consecutive hours in the berth.',
      'Count required drug or alcohol testing directed by the carrier, including travel to and from the test. Count any other work for a motor carrier, even unpaid, and any paid work for another employer.',
      'A meal stop can be off duty if you’re free to use the time as you like and have no responsibility for the truck or load. Rest in a parked truck can also count as off duty when you’re relieved. Time resting in a qualifying berth can be logged as sleeper berth.',
    ],
    watch: 'A paid side job can use up cycle hours before you climb in the truck.',
    cite: '49 CFR § 395.2 (on-duty time, (1)–(9)) · FMCSA off-duty time guidance, Q2 (78 FR 41852)',
  },
  {
    id: 'cycle-60-70',
    title: 'Which cycle applies, 60/7 or 70/8?',
    keywords: 'cycle rollover rolling week carrier day seven eight midnight recap',
    answer: 'Your carrier sets your cycle. A carrier that runs CMVs every day of the week can assign you 70 hours in 8 days or keep you on 60 hours in 7 days.',
    how: [
      'If the carrier doesn’t run CMVs every day of the week, it uses 60 hours in 7 days. The carrier’s operating schedule is what matters, even if you personally drive fewer days.',
      'Count today plus the previous 6 days on 60/7 or 7 days on 70/8. At the start of each carrier day, the oldest day rolls out of the total. That can give you cycle hours back without a restart.',
    ],
    watch: 'Use your carrier’s start time for the 24-hour day. Your hours can roll back in at a time other than midnight.',
    cite: '49 CFR §§ 395.2 (seven and eight consecutive days), 395.3(b)(1)–(2) · FMCSA cycle guidance, Q1',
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
    answer: 'Unexpected adverse weather or unusual road or traffic conditions can give you up to 2 more hours of driving time and up to 2 more hours in the driving window.',
    how: [
      'Use only the extra time you need to finish the run or reach a safe place for you, the truck, and the load. The exception applies when the conditions keep you from doing that safely within your normal daily limits.',
      'The conditions must be ones you didn’t know about and couldn’t reasonably know about before starting your duty day or driving after a qualifying rest. The same test applies to what your carrier knew or could reasonably know right before dispatch.',
    ],
    watch: 'Routine rush hour, forecasted weather, detention, or a known backup before dispatch don’t qualify. The 30-minute break and your 60- or 70-hour cycle still apply.',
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
      'Repositioning the truck at the carrier’s direction or deadheading for the next job is work. That includes bobtailing to pick up another trailer.',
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
      'FMCSA guidance treats moves inside a restricted yard as on-duty work. The time counts toward your cycle and does not stop your 14-hour window. If your carrier enables yard moves on your ELD, turn the category on before you move and off when it ends.',
    ],
    watch: 'Public roads and open-access lots like truck stops or fuel islands are outside the yard-move category, even for a short move.',
    cite: '49 CFR § 395.28(a)(1)(ii), (a)(2) · FMCSA yard-move guidance',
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
      'Any violation you already incurred stays on the record after the restart.',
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
      'There’s a separate option if the truck you drive doesn’t require a CDL. Stay within the same 150 air miles and return to your normal reporting location each shift. In any 7 consecutive days, you can drive up to hour 16 on 2 days and up to hour 14 on the other 5. Your carrier still keeps time records for six months. This option can’t be combined with the other short-haul option, the sleeper-berth rules, or the 16-hour big day.',
    ],
    watch: 'Getting back before hour 14 is only part of it. You also have to be released from duty by then.',
    cite: '49 CFR §§ 395.1(e)(1)–(2), 395.3(a)–(b), 395.8',
  },
  {
    id: 'sixteen-hour',
    title: 'The 16-hour short-haul exception',
    keywords: 'big day sixteen local return home extended shift duty tour',
    answer: 'If you qualify for a big day, you have a 16-hour window to drive in. You still get up to 11 hours behind the wheel.',
    how: [
      'On each of your last 5 duty tours, you must have returned to your normal work reporting location and been released there. On the big day, report to work after 10 straight hours off, return to that same reporting location, and be released there within 16 hours of coming on duty.',
      'You can use it once in any 7 consecutive days. A 34-hour restart lets you use it again sooner if you still meet the other conditions.',
    ],
    watch: 'Non-CDL short-haul drivers can’t use this exception. Going past hour 14 ends your short-haul timecard and 30-minute break exemption for that day, and your cycle still applies.',
    cite: '49 CFR §§ 395.1(o)(1)–(3), 395.1(e)(1)–(2), 395.3(a)(3), 395.3(b)–(c), 395.8',
    tool: 'legal',
  },
  {
    id: 'sleeper-berth',
    title: 'Taking your 10 in the sleeper',
    keywords: 'straight sleeper full ten mixed rest bunk cab mattress parked',
    answer: 'Ten hours straight in a qualifying sleeper berth meets your daily rest requirement. You can also get the full 10 by going straight from off duty to the sleeper or the other way around.',
    how: [
      'Log sleeper berth when you’re resting in a berth that meets the federal sleeper requirements. Those rules include the berth’s size, access, ventilation, sleeping equipment, and restraint.',
      'If you’re breaking the rest into two periods, see Split sleeper for how to pair them and leave the qualifying time out of the 14-hour window.',
    ],
    watch: 'A mattress in the cab doesn’t make it a sleeper berth. Use the sleeper status only for time you actually spend resting in a qualifying berth.',
    cite: '49 CFR §§ 395.1(g)(1)(i)(B)–(C), (ii)–(iii), 395.2 (on-duty time and sleeper berth), 395.8(b)(2), 393.76',
    tool: 'split',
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
      'Your 11-hour driving limit, 14-hour window, and cycle are your own. Your teammate’s rest never resets your clocks.',
    ],
    watch: 'Driving or doing other work between the two periods breaks the pairing. Passenger-seat time alone can’t replace the sleeper leg.',
    cite: '49 CFR §§ 395.1(g)(1)(i)(D)–(E), 395.1(g)(1)(ii), 395.2, 395.3(a)–(b)',
  },
  {
    id: 'eld-edits',
    title: 'Editing and certifying your ELD log',
    keywords: 'recertify annotation correction unidentified unassigned log change wrong driver',
    answer: 'You can fix a mistaken entry or add missing information to your ELD log. Driving time the ELD records while the truck is moving stays driving time.',
    how: [
      'Fix allowed errors, like training time you logged off duty by mistake, and add a note explaining each change or addition. Review and certify the day as soon as you finish the last required entry or correction, then send it to the carrier. Recertify after edits to a log you already sent.',
      'The carrier can propose changes after you submit the log. Review each one and confirm or reject it in the ELD. If you accept a change, make the correction, recertify, and send the corrected log back for the change to take effect. The ELD keeps the original record along with the edits.',
      'When the ELD asks about unidentified driving, claim only the time you drove. The carrier must review unidentified time and assign it to the right driver or explain why it’s still unassigned. A driving entry logged to the wrong teammate can be reassigned when you were both listed as co-drivers for that time and both confirm the change.',
    ],
    watch: 'If you forgot to turn on personal conveyance or yard move, add a note explaining the move. The driving entry stays on the log.',
    cite: '49 CFR §§ 395.28(a)(2), 395.30(b)–(f), 395.32(b)–(c) · Subpart B, Appendix A § 4.3.2.8.2(b) · FMCSA ELD edit guidance',
  },
  {
    id: 'eld-malfunction',
    title: 'What to do when your ELD malfunctions',
    keywords: 'data diagnostic outage broken logging backup paper transfer failure graph-grid',
    answer: 'Note the malfunction and tell your carrier in writing within 24 hours. Switch to paper if the ELD can’t accurately record or show your hours.',
    how: [
      'Rebuild the log for the current 24-hour period and the past 7 consecutive days on graph-grid paper, except for records you already have or can retrieve from the ELD. Keep a manual log until the ELD is back in service and show it if asked at an inspection.',
      'The carrier has 8 days to repair, service, or replace the ELD, starting when it learns of the malfunction or gets your notice, whichever comes first. Use paper only until it’s fixed or the repair period runs out. After that, the truck needs a working ELD unless FMCSA grants more time. The carrier can request more time from FMCSA within 5 days of your notice and must follow FMCSA’s extension rules.',
    ],
    watch: 'If the ELD still records correctly and can show the log, keep using it. If a transfer fails at an inspection, show the screen or printout. Report a transfer malfunction and follow the carrier’s and provider’s instructions for diagnostic alerts.',
    cite: '49 CFR §§ 395.34(a)–(d), 395.24(d) · FMCSA ELD malfunction and data transfer guidance',
  },
  {
    id: 'paper-logs',
    title: 'When you can use paper logs',
    keywords: 'glider pre-2000 vin 8 days in 30 manual logs recreational trailer eld exemption',
    answer: 'If you need a daily duty-status log but qualify for an ELD exception, your carrier can have you keep paper logs. If you qualify for the short-haul timecard exception that day, the carrier’s time records take the place of a daily log.',
    how: [
      'Your carrier can use paper if you need a daily log on 8 or fewer days in any 30-day period. Count days that require a log, including today if you need one.',
      'Paper is also allowed in driveaway-towaway if the truck you drive is part of the shipment or the vehicle being transported is a motor home or recreational vehicle trailer. The rule covers pre-2000 vehicles by VIN on the registration; FMCSA guidance looks to the engine model year — pre-2000 engines are exempt, while a 2000-or-newer engine requires an ELD.',
    ],
    watch: 'On the ninth day you need a log in that 30-day period, you need an ELD unless another exception applies. A malfunction that stops the ELD from recording or showing your hours is covered by the separate breakdown rule.',
    cite: '49 CFR §§ 395.1(e)(1)–(2), 395.8(a)(1)(i)–(ii), 395.34(a), 390.5 (driveaway-towaway) · FMCSA pre-2000 model year guidance',
  },
  {
    id: 'agricultural',
    title: 'The agricultural hauling exemption',
    keywords: 'sales barn agriculture ag farm harvest planting livestock bees grain fertilizer',
    answer: 'During the planting and harvest periods set by the state, qualifying agricultural hauls within 150 air miles can be exempt from federal hours limits and log requirements under Part 395.',
    how: [
      'For agricultural commodities, measure the 150 air miles from the source. That can be a farm, ranch, or a place like a grain elevator if the load still meets the agricultural commodity definition.',
      'For farm supplies used in agriculture, measure from the distribution point. The exemption covers wholesale or retail shipments to the farm or other place the supplies will be used, and shipments from a wholesale to a retail distribution point.',
      'Qualifying livestock hauls can also use the exemption within 150 air miles of the delivery point.',
    ],
    watch: 'For a longer haul, switch to the regular hours and logging rules when you leave the exempt area. Measure from the source, the supply distribution point, or the livestock\'s final destination, not from your terminal.',
    cite: '49 CFR §§ 395.1(k)(1)–(4), 395.2 (agricultural commodity, farm supplies, and livestock) · FMCSA agricultural commodity guidance (83 FR 26374)',
  },
  {
    id: 'utility-service',
    title: 'The utility service vehicle exemption',
    keywords: 'broadband public utility electric gas sewer water line crew outage service area',
    answer: 'Part 395 hours limits and log requirements don’t apply while you’re driving a qualifying utility service vehicle for public utility work.',
    how: [
      'The vehicle must be used to operate, repair, or maintain facilities needed to deliver a public utility service, such as power, water, or broadband. Work tied to getting the service to customers includes travel to, from, and between job sites.',
      'The vehicle must operate mainly within the utility’s service area, with occasional travel outside it allowed for an emergency the utility provider identifies. A vehicle can qualify whether the utility owns it, leases it, or rents it.',
    ],
    watch: 'Look at the work the vehicle is doing. A utility name on the door alone doesn’t qualify the trip.',
    cite: '49 CFR §§ 395.1(n), 395.2 (utility service vehicle, (1)–(3))',
  },
  {
    id: 'detention',
    title: 'Waiting at a shipper or receiver',
    keywords: 'detention dock delay appointment waiting layover relieved of duty',
    answer: 'Waiting for a door, a load, or a call to move is on duty unless your carrier fully relieves you. If you’re told to wait in the truck and stay ready to work, log it on duty.',
    how: [
      'To log the wait off duty, you have to be free of all work and responsibility for the truck and load, and free to use the time as you choose. Get the release in writing if you can so you have a record of when it started.',
    ],
    watch: 'Detention runs down the 14-hour window without using any of your 11 driving hours. Even an ordinary off-duty wait leaves the 14 running.',
    cite: '49 CFR §§ 395.2 (on-duty time, (1), (4)–(5)), 395.3(a)(2)–(3) · FMCSA off-duty time guidance, Q2 (78 FR 41852)',
  },
];
