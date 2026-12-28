"use strict";

const fs = require("fs");
const path = require("path");
const Marketing = require("../journey/marketing.js");

const COPY = {
  "appliance-repair": ["A working appliance is the job the next customer is waiting for.", "Landlords and homeowners call when a washer, dryer, or fridge stops. CariFive helps the repair firm win those jobs, including a same-week check of empty flats before the next tenant arrives."],
  cleaning: ["A finished clean, booked for the day the keys come back.", "Households, offices, and estate agents need a clean on a date. CariFive helps the cleaning firm win that work, including move-out cleans that let a listing photograph a ready home."],
  electrical: ["The next circuit, charger, or safer board should come to a named electrician.", "Homeowners and small firms look for someone who will do the work the site already lists. CariFive helps the electrical firm win those surveys, including a visit written into a kitchen studio’s quote."],
  "garage-doors": ["A failed door and a new door are two different customers.", "Households need a repair, or a measured replacement. CariFive helps the garage-door firm win both, including a dated invitation back before the first winter after a new door."],
  handyman: ["Three homes on one street can share one visit.", "Households and landlords with a short list of jobs want one visit that covers them. CariFive helps the handyman win that work, including a Saturday street slot that shares the travel."],
  hvac: ["Heat that starts when the household needs it is the job to win.", "Households and landlords look for a service, a repair, or an install. CariFive helps the heating firm win those customers, including a dated autumn service for boilers letting agents already know are due."],
  landscaping: ["A kept garden and a rebuilt garden are different customers.", "Households want a regular round, or a project visit. CariFive helps the landscaping firm win both, including a viewing evening on a finished lawn for the neighbouring houses."],
  locksmith: ["A lock change on the day a tenancy ends is work worth winning.", "Households, landlords, and shops need a lock changed or a door opened by someone authorised. CariFive helps the locksmith win that work, including a booking with the inventory clerk."],
  "pest-control": ["A named pest, treated on a date, is what the next customer buys.", "Homes and food businesses need a first treatment and a dated follow-up. CariFive helps the pest-control firm win those contracts, including a quiet-hour inspection before a restaurant’s health visit."],
  plumbing: ["A leak and a planned bathroom are two ways to win the next customer.", "Households need an urgent visit or a planned install. CariFive helps the plumbing firm win both, including an introduction at the moment a bathroom suite is chosen."],
  restoration: ["The first hour after water or fire is when the next customer chooses.", "Households and businesses need the first visit and a drying plan. CariFive helps the restoration firm win that call, including a one-page note an insurer can hand the policyholder."],
  roofing: ["A leak, or a roof that needs replacing, is the work to win.", "Households want a repair visit or a replacement survey. CariFive helps the roofing firm win those customers, including a roof check on streets already worked after a named storm."],
  hair: ["A booked occasion can bring a whole party through the door.", "People want a cut, colour, or a booked occasion with a named stylist. CariFive helps the salon win those customers, including one morning for a bride and her party."],
  massage: ["A named treatment at a named time is what the next client books.", "People want the treatment and the booking rule the practice already publishes. CariFive helps the massage practice win those clients, including a recovery evening after a running club’s long run."],
  "aba-providers": ["Families need a clear first administrative step.", "Families looking for ABA in a named place need the public start steps. CariFive helps the provider win those families, including a one-page start sheet a paediatric clinic can hand home. Clinical decisions stay with the care team."],
  dentistry: ["A first visit is easier to book when it does not cost a day off.", "People looking for a dentist or hygienist need a first visit for the treatments the practice lists. CariFive helps the practice win those patients, including a lunch-hour new-patient morning for local employers."],
  "mental-health-counselling": ["A first conversation should be easy to book, and private.", "People looking for counselling need the format, the fees, and the next step made plain. CariFive helps the practice win those clients, including a short evening introduction for workplace leads, with booking left to the person."],
  pharmacies: ["A new customer should know when to collect.", "People need a prescription collected or a named pharmacy service, at hours they can keep. CariFive helps the pharmacy win those customers, including a collection-hour card nearby clinics can send."],
  rehabilitation: ["The first appointment is how a referred patient becomes a customer.", "People with a referral, or people looking for physiotherapy, need the booking path the site describes. CariFive helps the practice win those patients, including a first assessment evening for a local sports club."],
  "physician-practices": ["New patients should be able to join without a Monday phone queue.", "People looking for a GP need a first visit and a clear way to join. CariFive helps the practice win those patients, including a named new-patient evening for nearby employers."],
  detailing: ["A wedding morning, a dealer’s Friday, and a private car are different customers.", "Private owners, dealers, and fleets need a named detail, with condition and access confirmed first. CariFive helps the detailer win that work, including a morning slot for cars arriving at a wedding venue."],
  "mobile-mechanic": ["The next customer wants the job done where the car is parked.", "Drivers need a named job that can be done on a drive. CariFive helps the mobile mechanic win those visits, including a driveway check a used-car buyer can book the week of handover."],
  "dog-walking": ["A new dog helps when it sits on a walk the round already does.", "Dog owners on those streets want a place on a named walk, with the group size stated. CariFive helps the walker win those regulars, including a walk card left with vets and groomers on the same streets."],
  grooming: ["The coat decides the booking, and the next customer wants that said plainly.", "Dog owners want a named groom and the time the coat needs. CariFive helps the groomer win those bookings, including a grooming morning for a breed club."],
  "academic-subjects": ["Exam-entry week is when parents choose a tutor.", "Students and parents want a first session with the tutor who covers that subject and level. CariFive helps the tutoring business win those families, including a parents’ evening in a named school hall."],
  languages: ["Exam, conversation, and workplace language are three different customers.", "Learners want the class that matches that purpose. CariFive helps the language school win those learners, including a lunchtime conversation table for staff who need the workplace language."],
  "hotels-accommodation": ["A guest can book the room because dinner is already held.", "Guests want a room, a date, and a stay they can book direct. CariFive helps the hotel win those stays, including a stay-and-table evening with a neighbouring restaurant."],
  "restaurants-fb": ["The quiet sitting can fill with people who already work next door.", "Diners want a table, a menu, and a night that suits them. CariFive helps the restaurant win those covers, including a named Tuesday table held for nearby offices until 12:30."],
  "event-venues-spaces": ["Empty midweek dates need to be seen by people who already book rooms.", "Organisers want a room, a date, and a capacity that fits. CariFive helps the venue win those bookings, including a weekday viewing breakfast for wedding planners."],
  "event-production-agencies": ["The next organiser should be able to walk through a finished show.", "Organisers need a named kind of production. CariFive helps the agency win those briefs, including a walk-through evening of one finished show for next year’s organisers."],
  "experiences-activities": ["The midweek departure can be the session a hotel guest can still join.", "People want a named experience on a named date. CariFive helps the experience business win those guests, including a quiet session sold through hotel concierges."],
  "membership-recurring-experiences": ["A friend of a current member is often the next person to join.", "People want to join and come back. CariFive helps the membership business win those members, including a first visit for a friend, then a shared membership."],
  "agency-creative": ["The next buyer should see one piece of work they can judge.", "Buyers need the kind of work the studio already shows. CariFive helps the agency win those briefs, including a breakfast for marketing leads in one sector the studio already serves."],
  "coaching-advisory": ["The next client should arrive with a named problem and a clear commitment.", "People whose problem matches the published work want a first conversation. CariFive helps the coach win those clients, including a closed session for managers, then an invitation to talk."],
  "fractional-interim": ["A board that has just named a gap is worth a precise first note.", "Firms need a named leadership gap filled for a named time. CariFive helps the fractional leader win those mandates, including one page on the decision the role must own."],
  "management-consulting": ["A buyer who can take one decision in a week is worth a working session.", "Sponsors need a named problem decided. CariFive helps the consultancy win those engagements, including a session on that decision alone."],
  "productised-services": ["Last year’s buyer is often the next sale.", "Buyers want the package the page already describes. CariFive helps the firm win more of that work, including a continuation offer in the same family of packages."],
  "specialist-b2b-expertise": ["The right buyer should recognise the problem before the call.", "Buyers who already publish that problem want proof they can open. CariFive helps the specialist firm win those conversations, including one dated proof note."],
  "mortgage-brokers": ["A first-time buyer is worth more when the papers are named in advance.", "Buyers and remortgage clients want a prepared first meeting. CariFive helps the broker win those meetings, including a first-buyer evening with estate agents."],
  "credit-brokers": ["A complete file is what a dealer’s buyer can leave with.", "People want a named credit introduction, with the steps and documents listed. CariFive helps the broker win those introductions, including a same-day document check at the dealership. Nothing here implies approval."],
  "financial-intermediaries": ["An introduction works when both sides hear the next step.", "Firms need the introduction the site describes. CariFive helps the intermediary win those handoffs, including a closed breakfast where the next step is said before any file moves."],
  "retail-banks": ["A first account starts more cleanly when the papers are already named.", "People want a named account and a clear start. CariFive helps the bank win those applicants, including a document checklist in university welcome packs."],
  "commercial-banks": ["A merchant who arrives with the file already listed is a customer worth winning.", "Businesses that match the published types want an onboarding start. CariFive helps the bank win those merchants, including a merchant-file clinic at a local chamber."],
  "consumer-lenders": ["A suitable applicant should see the total cost before applying.", "People want the cost, the documents, and the process in plain words. CariFive helps the lender win those applications, including the cost beside a life event the page already mentions. Nothing here implies approval."],
  "business-lenders": ["An owner will gather the file if the file is plain.", "Owners want a named facility and a complete pack. CariFive helps the lender win those applications, including a pack checklist an accountant can hand over the week a facility is discussed."],
  "credit-unions": ["People inside the common bond should hear how to join in one page.", "People who can join want membership and the products the site names. CariFive helps the credit union win those members, including a payday-week visit to workplaces inside the bond."],
  "insurance-brokers": ["Renewal season is when a trade association’s members are already looking.", "People and firms need the covers the site lists, reviewed by a licensed broker. CariFive helps the broker win those reviews, including a renewal clinic two months before the season."],
  "insurance-agencies": ["A local buyer should be able to meet the agency in the town the book already serves.", "Local clients in those trades and towns want a conversation about the local book. CariFive helps the agency win those clients, including a Saturday desk in those towns."],
  "insurance-companies": ["The three questions customers already ask belong on one public page.", "People comparing a named product want the public terms, dated to the page. CariFive helps the insurer win those quotes, including an invitation to people who have read that page."],
  "asset-managers": ["A consultant can file a dated mandate note. A general market letter is easier to ignore.", "Professional buyers of the published strategies want the mandate, the date, and the source. CariFive helps the manager win those conversations."],
  "wealth-managers": ["A suitable family arrives prepared when the first-meeting papers are named.", "People who match the published client want a first meeting. CariFive helps the firm win those meetings, including a client evening with solicitors. Personal recommendations stay with the adviser."],
  "investment-advisers": ["Scope and fees should be plain before a discovery meeting.", "People want the public scope stated before they book. CariFive helps the adviser win those meetings, including a pension-clinic hour for employers. No personal recommendation is made on the day."],
  "family-offices": ["A discreet first conversation starts with the next paper to bring.", "Families and advisers need to tell from the public words that the work fits. CariFive helps the office win those conversations, including a short private note for advisers who already sit with those families."],
  "accounting-firms": ["A new limited company chooses an accountant in the month it incorporates.", "People and firms need the services the site lists. CariFive helps the firm win those clients, including a first-year calendar sent in that first month."],
  "tax-advisers": ["January is when people whose situation changed start looking.", "People whose tax situation matches the published work want a scoping conversation. CariFive helps the adviser win those clients, including a January evening. The page does not give tax advice."],
  "bookkeeping-services": ["A new shop’s books can start with the firm in the week it opens.", "Small businesses want the rhythm the site describes. CariFive helps the bookkeeper win those clients, including a month-end starter pack."],
  "payroll-providers": ["The week the first person is hired is when payday needs a calendar.", "Employers want payday to run on a named date. CariFive helps the payroll firm win those employers, including a payday calendar in that first week."],
  "sovereign-wealth-fund-intelligence": ["A reader who can open every source will come back for the next note.", "Readers need a checkable note on a named question. CariFive helps the research team win those readers, including one dated note to people who already follow that question."]
};

const lines = ["\"use strict\";", "", "module.exports = {"];
Object.keys(COPY).forEach(function (slug, index, list) {
  const book = Marketing.PLAYBOOKS[slug];
  const pair = COPY[slug];
  const copy = {
    headline: pair[0],
    lead: pair[1],
    pains: [
      ["Who to win", "The customers to win are " + book.customers + "."],
      ["An unusual way in", book.unusual],
      ["The first offer", "The first step that earns the work is " + book.offer + "."]
    ],
    helps: [
      ["A free reading first", "CariFive reads what a new customer can already see, or starts from this kind of business if there is no website. The marketing plan comes after you write your goals."],
      ["A plan for this business", "You name the customers and revenue you want. The plan says who to reach, which unusual approach to use, and the order of the month."],
      ["Drafts you can approve", "Posts, first messages, follow-up, emails, review requests, page copy, and customer stories arrive as finished drafts. Paid marketing runs only if you allow it. Nothing is published or sent until you approve it."]
    ]
  };
  lines.push("  " + JSON.stringify(slug) + ": " + JSON.stringify(copy, null, 2).replace(/\n/g, "\n  ") + (index === list.length - 1 ? "" : ","));
});
lines.push("};", "");
if (Object.keys(COPY).length !== 58) throw new Error("Need 58 niche pages, have " + Object.keys(COPY).length);
fs.writeFileSync(path.join(__dirname, "..", "content", "niches.js"), lines.join("\n"));
console.log("Wrote copy for " + Object.keys(COPY).length + " businesses.");
