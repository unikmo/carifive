"use strict";

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CariFiveMarketing = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PLAYBOOKS = {
    "appliance-repair": { unusual: "Ask building managers for the appliance list in empty flats, then offer a same-week check before the next tenant arrives.", customers: "landlords and homeowners who need a named appliance working again", offer: "a first-visit repair with the model number confirmed before anyone travels" },
    cleaning: { unusual: "Offer estate agents a move-out clean that is booked the day the keys come back, so the listing photographs a ready home.", customers: "households, offices, and agents who need a finished clean on a date", offer: "a dated clean with the rooms and the finish written down" },
    electrical: { unusual: "Partner with kitchen studios: every new kitchen quote includes a named electrician visit for the extra circuits.", customers: "homeowners and small firms adding circuits, chargers, or a safer board", offer: "a survey for the work the site already lists" },
    "garage-doors": { unusual: "Leave a dated service card with every new door, then invite that household back before the first winter.", customers: "households whose door or opener has failed, and buyers of a new door", offer: "a repair or a measured replacement, named as two different visits" },
    handyman: { unusual: "Sell a Saturday street slot: three homes on one road share one visit and one travel charge.", customers: "households and landlords with a short list of jobs on one street", offer: "one visit that covers the listed jobs" },
    hvac: { unusual: "Ask letting agents for the boilers due this autumn, and offer those landlords a dated service before the first cold week.", customers: "households and landlords who want heat that starts when they need it", offer: "a service visit, a repair, or an install, named separately" },
    landscaping: { unusual: "Photograph one finished garden on a street, then invite the neighbouring houses to a viewing evening on that lawn.", customers: "households who want a garden kept, or a garden rebuilt", offer: "a regular round or a project visit, named as different work" },
    locksmith: { unusual: "Offer letting agents a lock change on the day a tenancy ends, booked with the inventory clerk.", customers: "households, landlords, and shops that need a lock changed or a door opened by someone authorised", offer: "a named lock job with the price factors written down" },
    "pest-control": { unusual: "Offer restaurants a quiet-hour inspection before the health visit they already expect.", customers: "homes and food businesses that need a named pest treated", offer: "a first treatment and the follow-up visit, both dated" },
    plumbing: { unusual: "Ask bathroom showrooms to introduce you at the point a customer chooses the suite, before the old bathroom is stripped.", customers: "households with a leak, or a bathroom they want fitted", offer: "an urgent visit or a planned install, named separately" },
    restoration: { unusual: "Give insurers a one-page first-hour note they can hand the policyholder, so the call comes to you while the water is still there.", customers: "households and businesses after water, fire, or storm damage", offer: "the first visit and the drying plan, in the words the site already uses" },
    roofing: { unusual: "After a named storm, write to streets you already worked on and offer a roof check before the next rain.", customers: "households with a leak, or a roof they want replaced", offer: "a repair visit or a replacement survey" },
    hair: { unusual: "Invite a bride and her party for one morning, priced as a single booking, then ask each guest for their own later appointment.", customers: "people who want a cut, colour, or a booked occasion", offer: "the service and the stylist, with the time the site already states" },
    massage: { unusual: "Offer local running clubs a recovery evening after their long run, with a first visit priced for the group.", customers: "people who want a named treatment at a named time", offer: "the treatment and the booking rule the site publishes" },
    "aba-providers": { unusual: "Give paediatric clinics a one-page start sheet families can take home, so the first administrative step is already clear.", customers: "families looking for a named ABA service in a named place", offer: "the public start steps, with clinical decisions left to the care team" },
    dentistry: { unusual: "Offer local employers a lunch-hour new-patient morning, so people book a first visit without taking a day off.", customers: "people looking for a dentist, a hygienist, or a named treatment", offer: "a first visit for the treatments the practice already lists" },
    "mental-health-counselling": { unusual: "Offer workplace wellbeing leads a short evening introduction, with booking left to the person, not the employer.", customers: "people looking for counselling, with format, fees, and the next step made plain", offer: "a first conversation in the format the site already names" },
    pharmacies: { unusual: "Invite nearby clinics to send patients a collection-hour card, so a new customer knows when to come.", customers: "people who need a prescription collected or a named pharmacy service", offer: "the services and hours the site already publishes" },
    rehabilitation: { unusual: "Ask local sports clubs for members coming back from injury, and offer a first assessment evening.", customers: "people with a referral, or people looking for physiotherapy or occupational therapy", offer: "the first appointment and the booking path the site describes" },
    "physician-practices": { unusual: "Offer nearby employers a named new-patient evening, so people join the practice without waiting on a Monday phone queue.", customers: "people looking for a GP or a named clinic service", offer: "a first visit and the joining steps the practice already publishes", invite: "This month we are holding a new-patient evening for people who work near the practice, so joining does not have to wait on a Monday phone queue." },
    detailing: { unusual: "Offer wedding venues a morning slot for the cars that arrive that day, booked with the venue coordinator.", customers: "private owners, dealers, and fleets the site says it serves", offer: "a named detail with condition and access confirmed first" },
    "mobile-mechanic": { unusual: "Partner with used-car sellers: every handover includes a driveway check the buyer can book that week.", customers: "drivers who need a named job done where the car is parked", offer: "the jobs the site says can be done on a drive" },
    "dog-walking": { unusual: "Leave a walk card with vets and groomers on the same streets as the morning round.", customers: "dog owners on the streets the walk already covers", offer: "a place on a named walk, with group size stated" },
    grooming: { unusual: "Offer breed clubs a grooming morning, then invite each owner to book the next coat date before they leave.", customers: "dog owners who want a named groom", offer: "the service and the time the coat needs" },
    "academic-subjects": { unusual: "Run a parents' evening at a named school hall on exam-entry week, with trial sessions booked that night.", customers: "students and parents looking for a named subject and level", offer: "a first session with the tutor who covers that subject" },
    languages: { unusual: "Offer employers a lunchtime conversation table for staff who already live in the city and need the workplace language.", customers: "learners with a named purpose: exam, conversation, or work", offer: "the class that matches that purpose" },
    "hotels-accommodation": { unusual: "Invite neighbouring restaurants to sell a stay-and-table evening, so a guest books the room because dinner is already held.", customers: "guests looking for a room, a date, and a stay they can book direct", offer: "the room and the extras the hotel already sells" },
    "restaurants-fb": { unusual: "Give nearby offices a named Tuesday table held until 12:30, so the quiet sitting fills with people who already work next door.", customers: "diners looking for a table, a menu, and a night that suits them", offer: "a booking for a sitting the kitchen can serve" },
    "event-venues-spaces": { unusual: "Offer wedding planners a weekday viewing breakfast, so empty midweek dates are seen by people who already book rooms.", customers: "organisers looking for a room, a date, and a capacity that fits", offer: "a viewing of a named space" },
    "event-production-agencies": { unusual: "Publish one finished show as a walk-through evening for the next year's organisers.", customers: "organisers who need a named kind of production", offer: "a conversation about a show the site already shows you can deliver" },
    "experiences-activities": { unusual: "Sell the midweek departure to hotel concierges as the quiet session their guests can still join.", customers: "people looking for a named experience on a named date", offer: "a place on a session that still has room" },
    "membership-recurring-experiences": { unusual: "Invite a friend of a current member to the first visit free, then offer both a shared membership.", customers: "people who want to join and come back", offer: "the first visit and what membership includes" },
    "agency-creative": { unusual: "Host a breakfast for marketing leads in one sector you already serve, built around one piece of work they can see.", customers: "buyers who need the kind of work the site already shows", offer: "a first conversation about a named brief" },
    "coaching-advisory": { unusual: "Offer HR leads a closed session for managers who already have a named problem, then invite those managers to a first conversation.", customers: "people whose problem matches the work the site describes", offer: "a first conversation with a clear commitment" },
    "fractional-interim": { unusual: "Write to boards that have just named a gap, with one page on the decision that role must own.", customers: "firms that need a named leadership gap filled for a named time", offer: "a conversation about scope, time, and the decision" },
    "management-consulting": { unusual: "Publish one decision a buyer can take in a week, then invite that buyer to a working session on that decision alone.", customers: "sponsors who need a named problem decided", offer: "a first diagnostic tied to that decision" },
    "productised-services": { unusual: "Offer last year's buyers the next package in the same family, priced as a continuation rather than a new sale.", customers: "buyers who want the package the page already describes", offer: "the named package, with what is included" },
    "specialist-b2b-expertise": { unusual: "Send one proof note to buyers who already publish the problem you solve, with the source they can open.", customers: "buyers who recognise the problem the site names", offer: "a conversation about that problem" },
    "mortgage-brokers": { unusual: "Give estate agents a first-buyer evening, with the papers named before anyone sits down.", customers: "buyers and remortgage clients who want a prepared first meeting", offer: "a meeting with the preparation list already sent" },
    "credit-brokers": { unusual: "Offer car dealers a same-day document check so a buyer leaves with a complete file, not a promise of approval.", customers: "people who want a named credit introduction", offer: "the steps and documents the site already lists" },
    "financial-intermediaries": { unusual: "Host a closed introduction breakfast where both sides hear the next step before any file moves.", customers: "firms that need the introduction the site describes", offer: "a named introduction with the next step written down" },
    "retail-banks": { unusual: "Place a document checklist in university welcome packs, so a first account starts with the papers already named.", customers: "people who want a named account and a clear start", offer: "the product, the fees, and the documents the pages state" },
    "commercial-banks": { unusual: "Offer local chambers a merchant-file clinic, so a business arrives with the documents already listed.", customers: "businesses that match the types the site says it serves", offer: "an onboarding start with the public file named" },
    "consumer-lenders": { unusual: "Show the total cost beside a named life event the page already mentions, so a suitable applicant can decide before applying.", customers: "people who want the cost, the documents, and the process in plain words", offer: "an application start that never implies approval" },
    "business-lenders": { unusual: "Give accountants a pack checklist they can hand a client the week a facility is discussed.", customers: "owners who want a named facility and a complete file", offer: "the facility and the documents the site asks for" },
    "credit-unions": { unusual: "Visit the workplaces inside the common bond on payday week, with joining explained in one page.", customers: "people who can join under the published bond", offer: "membership and the products the site names" },
    "insurance-brokers": { unusual: "Offer trade associations a renewal clinic two months before the season their members already insure.", customers: "people and firms who need the covers the site lists", offer: "a review with a licensed broker, never a promise of cover" },
    "insurance-agencies": { unusual: "Hold a Saturday desk in the towns the book already serves, so a local buyer meets the agency in person.", customers: "local clients in the trades and towns the site names", offer: "a conversation about the local book" },
    "insurance-companies": { unusual: "Put the three questions customers already ask on one public page, then invite a quote from people who have read it.", customers: "people comparing a named product", offer: "the public terms, dated to the page" },
    "asset-managers": { unusual: "Send consultants a dated one-page mandate note they can file, instead of a general market letter.", customers: "professional buyers of the strategies the site names", offer: "the mandate, the date, and the source" },
    "wealth-managers": { unusual: "Offer solicitors a client evening on the papers a first meeting needs, so a suitable family arrives prepared.", customers: "people who match the client the site describes", offer: "a first meeting with the preparation list sent ahead" },
    "investment-advisers": { unusual: "Give employers a pension-clinic hour where staff can book a later advice meeting, with no personal recommendation on the day.", customers: "people who want the scope and fees made plain before a meeting", offer: "a discovery meeting with the public scope stated" },
    "family-offices": { unusual: "Write a short private note for advisers who already sit with the families the site describes, naming the next paper to bring.", customers: "families and advisers who can tell from the public words that the work fits", offer: "a discreet first conversation" },
    "accounting-firms": { unusual: "Offer new limited companies a first-year calendar in the month they incorporate, so the firm is chosen before the first deadline.", customers: "people and firms who need the services the site lists", offer: "a first conversation about a named service" },
    "tax-advisers": { unusual: "Run a January evening for people whose situation changed this year, with the situations the site already takes.", customers: "people whose tax situation matches the published work", offer: "a scoping conversation, not tax advice on a page" },
    "bookkeeping-services": { unusual: "Give new shop owners a month-end starter pack in the week they open, so the books start with the firm.", customers: "small businesses that want the rhythm the site describes", offer: "a first month of books on a named rhythm" },
    "payroll-providers": { unusual: "Offer new employers a payday calendar in the week they hire the first person.", customers: "employers who want payday to run on a named date", offer: "the employer steps and the dates the site publishes" },
    "sovereign-wealth-fund-intelligence": { unusual: "Send one dated note to readers who already follow a named question, with every source openable.", customers: "readers who need a checkable note on a named question", offer: "the research the site already shows" }
  };

  const KIT_JOBS = [
    { id: "voice", title: "Your voice", action: "none" },
    { id: "social", title: "Social media", action: "publish" },
    { id: "paid", title: "Paid marketing", action: "spend" },
    { id: "outreach", title: "First contact", action: "send" },
    { id: "followup", title: "Follow-up", action: "send" },
    { id: "community", title: "Community replies", action: "send" },
    { id: "email", title: "Email sequences and offers", action: "send" },
    { id: "reviews", title: "Review requests", action: "send" },
    { id: "pages", title: "Offers, landing pages, and website copy", action: "publish" },
    { id: "stories", title: "Customer stories", action: "publish" },
    { id: "ads", title: "Ad results and upgrades", action: "spend" },
    { id: "month", title: "New customers and revenue this month", action: "none" }
  ];

  function playbook(slug) {
    return PLAYBOOKS[slug] || {
      unusual: "Invite a neighbouring business that already serves the same customers to a joint evening, so a new customer meets you through someone they already trust.",
      customers: "people who already need the work this business does",
      offer: "a first conversation about the work the business already does",
      invite: "We are inviting neighbouring customers to meet us through a business they already trust."
    };
  }

  function bookFor(audit) {
    const slug = audit && audit.niche && audit.niche.slug;
    if (slug && PLAYBOOKS[slug]) return PLAYBOOKS[slug];
    const text = publicLines(audit).join(" ");
    if (/cruise/i.test(text) || /cruise/i.test((audit.niche && audit.niche.addon) || "")) {
      return {
        unusual: "Offer cruise operators a short walkthrough of the passenger journey inside the app they already run.",
        customers: "cruise-line operators",
        offer: "a pilot conversation about the guest-experience layer",
        invite: "We can walk your guest-experience team through the passenger journey inside the app you already run."
      };
    }
    if (/software|platform|pilot/i.test(text)) {
      return {
        unusual: "Offer a short pilot conversation to operators who already publish the problem the product solves.",
        customers: "operators who need the product the public pages describe",
        offer: "a pilot conversation",
        invite: "We can show the product against the problem your team already has."
      };
    }
    return playbook(slug);
  }

  function spokenInvite(book) {
    if (book.invite) return book.invite;
    return String(book.unusual || "")
      .replace(/^Offer /, "We are offering ")
      .replace(/^Ask /, "We are asking ")
      .replace(/^Invite /, "We invite ")
      .replace(/^Give /, "We are giving ")
      .replace(/^Partner /, "We are partnering ")
      .replace(/^Sell /, "We are offering ")
      .replace(/^Run /, "We are running ")
      .replace(/^Host /, "We are hosting ")
      .replace(/^Publish /, "We are publishing ")
      .replace(/^Send /, "We are sending ")
      .replace(/^Write /, "We are writing ")
      .replace(/^Leave /, "We are leaving ")
      .replace(/^Photograph /, "We are photographing ")
      .replace(/^Visit /, "We are visiting ")
      .replace(/^Place /, "We are placing ")
      .replace(/^Show /, "We are showing ")
      .replace(/^Put /, "We are putting ");
  }

  function placeOf(answers, audit) {
    return (answers && answers.geography) || (audit.geography && audit.geography.label) || "the place you serve";
  }

  function nameOf(answers, audit) {
    return (answers && answers.businessName) || (audit.niche && audit.niche.addon) || "your business";
  }

  function goalAsksGrowth(goals) {
    return /\b(more|grow|growth|increase|new customers?|revenue|bookings?|enquir)/i.test(goals || "");
  }

  function publicLines(audit) {
    const lines = [];
    [audit && audit.summary, audit && audit.detailed].forEach(function (doc) {
      (doc && doc.sections || []).forEach(function (section) {
        (section.paragraphs || []).forEach(function (line) { if (line) lines.push(String(line)); });
      });
    });
    return lines;
  }

  function quotedPhrases(audit) {
    const found = [];
    const lines = publicLines(audit).slice().sort(function (a, b) {
      const score = function (line) { return /public description says/i.test(line) ? 0 : /describes itself as/i.test(line) && /tisonik\.com\/"|https:\/\/tisonik\.com\/\./i.test(line) ? 1 : 2; };
      return score(a) - score(b);
    });
    lines.forEach(function (line) {
      if (found.length && !/public description says|describes itself as/i.test(line)) return;
      if (!found.length && !/public description says/i.test(line) && /integration|cookie|privacy/i.test(line)) return;
      const matches = String(line).match(/“[^”]{20,240}”/g) || [];
      matches.forEach(function (item) {
        const clean = item.replace(/^“|”$/g, "").trim();
        if (!clean || /\|/.test(clean) || clean.split("·").length > 2) return;
        if (/^(one-ship pilot|contact)(,|\s)/i.test(clean)) return;
        if (clean.indexOf(".") === -1 && clean.split(",").length > 2) return;
        if (/legal operator|cookie|privacy|terms governing|imprint|handles website/i.test(clean)) return;
        if (found.indexOf(clean) === -1) found.push(clean);
      });
    });
    return found.slice(0, 3);
  }

  function voiceFrom(audit, answers) {
    const name = nameOf(answers, audit);
    const place = placeOf(answers, audit);
    const quotes = quotedPhrases(audit);
    const goal = (answers && answers.goals) || "";
    const constraint = (answers && answers.constraints) || "";
    if (quotes.length) {
      return name + " already speaks in public like this: “" + quotes[0] + "”" + (quotes[1] ? " Another public line is: “" + quotes[1] + "”" : "") + " Posts, emails, ads, and replies should stay that close to the published voice: specific, calm, and free of slogans the pages do not use.";
    }
    return name + " has no website on this reading, so the voice is taken from the checklist. The owner wrote the goal as: “" + (goal || "win more customers") + "”" + (constraint ? " The owner also asked to keep this in view: “" + constraint + "”" : "") + " Use short sentences, name " + place + ", and speak as the owner of " + name + " would speak to a new customer.";
  }

  function channelFor(slug, audit) {
    const blob = publicLines(audit).join(" ") + " " + ((audit && audit.niche && audit.niche.addon) || "");
    if (/cruise|software|pilot/i.test(blob) || slug === "general") return "LinkedIn and a short email, because the buyer wants a clear first note before a meeting.";
    if (/hotel|restaurant|hair|massage|grooming|dentistry|physician|pharmacy/.test(slug || "")) return "Instagram and the local Google listing, because new customers look there before they book.";
    if (/hvac|plumb|electric|roof|locksmith/.test(slug || "")) return "Google and a local Facebook page, because people search when the need is urgent or seasonal.";
    if (/consult|agency|account|tax|wealth|insurance|bank|fund/.test(slug || "")) return "LinkedIn and a short email, because the buyer wants a clear first note before a meeting.";
    return "The channel those customers already use, starting with one place you can keep each week.";
  }

  function planFrom(audit, submission) {
    const answers = submission.answers;
    const book = bookFor(audit);
    const place = placeOf(answers, audit);
    const name = nameOf(answers, audit);
    const supports = [];
    const challenges = [];
    if (goalAsksGrowth(answers.goals)) {
      supports.push("Your goal asks for more customers or more revenue. This month’s plan is built to win those customers for " + name + " in " + place + ".");
    } else {
      challenges.push("Your goal is “" + answers.goals + "”. The plan still aims at new customers and revenue, and it keeps your wording in view.");
    }
    if (answers.geography && audit.geography && audit.geography.status === "SUPPORTED" && audit.geography.label) {
      const same = answers.geography.toLowerCase().indexOf(audit.geography.label.toLowerCase()) !== -1 || audit.geography.label.toLowerCase().indexOf(answers.geography.toLowerCase()) !== -1;
      if (same) supports.push("You place the work in “" + answers.geography + "”. That agrees with the country named by the website address, " + audit.geography.label + ".");
      else challenges.push("You place the work in “" + answers.geography + "”. The website address points to " + audit.geography.label + ". The plan keeps the place you named.");
    } else if (!answers.geography) {
      challenges.push("The goal does not yet name the place. Add the towns or region so the month can aim at customers there.");
    } else {
      supports.push("You place the work in “" + answers.geography + "”. The plan uses that place.");
    }
    if (audit.noWebsite || !audit.url) {
      supports.push("There is no website on this reading. The plan uses the kind of business you chose, your goals, and the place you named.");
    } else if (!audit.pagesOpened) {
      challenges.push("The public pages were not opened. The plan uses your goals, the kind of business, and the place. It does not claim the website already shows this goal.");
    } else {
      supports.push("The public pages were read first. The month starts from your goals and from what a new customer can already see.");
    }
    if (audit.niche && audit.niche.slug === "general") {
      supports.push("CariFive does not yet cover this kind of business as a named specialism. The plan still uses your goals, the public reading, and an unusual way to win customers.");
    }
    const quotes = quotedPhrases(audit);
    const say = quotes.length
      ? "Say what the public pages already say, starting with “" + quotes[0] + "”, then invite the first step."
      : "Say who " + name + " helps in " + place + ", name " + book.offer + ", and ask for one next step.";
    const month = [
      "Week 1. Agree the voice, then publish the landing-page copy after you approve it. Put the unusual approach in front of " + book.customers + " in " + place + ".",
      "Week 2. Send the first-contact notes to people worth reaching. Keep follow-up for anyone who already heard from " + name + ".",
      "Week 3. Send the three emails and the offer. Ask recent happy customers for a review. Reply to community comments with drafts you approve.",
      "Week 4. Count new customers and revenue. If you allowed paid marketing, read the ad figures and approve any upgrade before spend changes."
    ];
    return {
      title: "Marketing plan",
      niche: audit.niche,
      geography: answers.geography,
      goals: answers.goals,
      constraints: answers.constraints,
      businessName: answers.businessName,
      supports: supports,
      challenges: challenges,
      unusual: book.unusual,
      who: "This month, " + name + " should reach " + book.customers + " in " + place + ".",
      channels: channelFor(audit.niche && audit.niche.slug, audit),
      message: say,
      month: month,
      how: ["Reach " + book.customers + " in " + place + ".", "Lead with " + book.offer + ".", say].concat(month),
      pagesNote: "This plan starts after your checklist. It uses your goals, the kind of business, and the place. Publishing, sending, and any spend wait for your approval.",
      noWebsite: !!(audit.noWebsite || !audit.url)
    };
  }

  function draft(id, kind, title, body, action) {
    return { id: id, kind: kind, title: title, body: body, action: action || "none", status: "draft" };
  }

  function kitFrom(audit, submission, brief, options) {
    const answers = (submission && submission.answers) || {};
    const book = bookFor(audit);
    const place = placeOf(answers, audit);
    const name = nameOf(answers, audit);
    const voice = (options && options.voice) || voiceFrom(audit, answers);
    const paidAllowed = !!(options && options.paidAllowed);
    const quotes = quotedPhrases(audit);
    const invite = spokenInvite(book);
    const offerLead = book.offer.charAt(0).toUpperCase() + book.offer.slice(1);
    const audience = String(book.customers || "").replace(/^people looking for /i, "").replace(/^people who /i, "");
    const publicLine = quotes[0] ? "\n\n" + quotes[0] : "";
    const postLead = /^cruise/i.test(book.customers) ? "For cruise-line teams in " + place + "." : "Looking for " + audience + " in " + place + "?";
    const post = postLead + "\n\n" + name + " can help with " + book.offer + "." + publicLine + "\n\n" + invite + "\n\nIf that is useful, send a message and we will confirm the first step.";
    const first = "Hello,\n\nI am writing from " + name + " in " + place + ". We help " + book.customers + ".\n\n" + invite + "\n\nIf you would like " + book.offer + ", reply with a day that suits you and we will send the details.\n\nKind regards\n" + name;
    const follow = "Hello again,\n\nI wrote last week about " + book.offer + " at " + name + " in " + place + ". If this is a better week, reply and we will hold a time for you.\n\nKind regards\n" + name;
    const community = "Thank you for writing. " + name + " helps " + book.customers + " in " + place + ". We can start with " + book.offer + ". Send us a message and we will reply with the next step.";
    const emailNeed = /^cruise/i.test(book.customers) ? "If you run a cruise line" : "If you need " + audience + " in " + place;
    const emails = "Email 1\nSubject: A first step with " + name + "\n\nHello,\n\n" + emailNeed + ", " + name + " can start with " + book.offer + ". Reply to this email and we will confirm the next step.\n\n" + name + "\n\nEmail 2\nSubject: What happens first\n\nHello,\n\nThe first step is simple. Tell us what you need, and we will say whether that is the right start. There is no obligation to book until you are ready.\n\n" + name + "\n\nEmail 3\nSubject: A time this month\n\nHello,\n\nWe still have room this month for people in " + place + " who want " + book.offer + ". Reply with a day that suits you and we will confirm it.\n\n" + name;
    const offer = "This month, " + name + " is offering " + book.offer + " for new customers in " + place + ". " + invite + " Reply to this message and we will confirm the first appointment.";
    const review = "Thank you for choosing " + name + ". If the work helped, would you leave a short review? A few honest sentences help the next customer in " + place + " decide.";
    const page = name + " in " + place + "\n\n" + offerLead + "." + publicLine + "\n\n" + invite + "\n\nTell us what you need. We will reply with the first step and a time that works.";
    const story = "A new customer in " + place + " came to " + name + " for " + book.offer + ". They wanted a clear first step and a time they could keep. After the work, they knew what had happened and what to do next. Publish this story only after that customer agrees to share it.";
    const drafts = [
      draft("voice-1", "voice", "Voice for posts, ads, emails, and replies", voice, "none"),
      draft("social-1", "social", "Social recommendation", channelFor(audit.niche && audit.niche.slug, audit) + " Post the unusual approach once a week, and keep the rest of the week for replies.", "none"),
      draft("social-2", "social", "Draft post", post, "publish"),
      draft("outreach-1", "outreach", "Who is worth a first message", "Write first to " + book.customers + " in " + place + " who have not yet spoken with " + name + ". A first message is a new conversation. Follow-up comes later, and only after that first note.", "none"),
      draft("outreach-2", "outreach", "Draft first message", first, "send"),
      draft("followup-1", "followup", "Draft follow-up", follow, "send"),
      draft("community-1", "community", "Draft community reply", community, "send"),
      draft("email-1", "email", "Three emails", emails, "send"),
      draft("email-2", "email", "Draft offer", offer, "send"),
      draft("reviews-1", "reviews", "Draft review request", review, "send"),
      draft("pages-1", "pages", "Draft landing-page copy", page, "publish"),
      draft("stories-1", "stories", "Draft customer story", story, "publish"),
      draft("ads-1", "ads", "Ad tracking note", paidAllowed ? "Share this month’s spend, clicks, and enquiries. If enquiries are thin, the next draft can narrow the audience to " + book.customers + " in " + place + ". Spend stays unchanged until you approve a change." : "Paid marketing stays off until you allow it. No paid campaign is drafted until then.", "none"),
      draft("month-1", "month", "Monthly new customers and revenue", "Enter this month’s new customers and revenue below. The view will sit beside any ad figures, so you can see whether the month paid.", "none")
    ];
    if (paidAllowed) {
      drafts.push(draft("paid-1", "paid", "Draft paid campaign", "Headline: " + name + " in " + place + "\nText: " + offerLead + ". " + invite + "\nAudience: " + book.customers + " in " + place + ".\nSpend does not change until you approve this draft.", "spend"));
    }
    return {
      title: "Marketing kit",
      businessName: name,
      niche: audit.niche,
      geography: place,
      goals: answers.goals || (brief && brief.goals) || "",
      voice: voice,
      paidAllowed: paidAllowed,
      unusual: book.unusual,
      jobs: KIT_JOBS,
      drafts: drafts,
      metrics: (options && options.metrics) || { newCustomers: "", revenue: "", adSpend: "", adResults: "" },
      approvalNote: "Every post, message, page, and spend change stays a draft until you approve it. Approval records your yes. Connected social and ad accounts are still needed before anything can go live.",
      connectionsNote: "Social accounts and ad accounts are not connected on this kit yet. You can still review every draft.",
      noWebsite: !!(audit.noWebsite || !audit.url)
    };
  }

  function approveDraft(kit, draftId, decision) {
    const next = JSON.parse(JSON.stringify(kit));
    const item = next.drafts.find(function (row) { return row.id === draftId; });
    if (!item) return { error: "missing-draft" };
    if (item.kind === "paid" && !next.paidAllowed) return { error: "paid-not-allowed" };
    if (item.action === "spend" && !next.paidAllowed) return { error: "paid-not-allowed" };
    item.status = decision === "hold" ? "held" : "approved";
    item.decidedAt = new Date().toISOString();
    return { kit: next };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
    });
  }

  function planHtml(brief) {
    function list(title, rows) {
      return "<section><h2>" + title + "</h2>" + (rows || []).map(function (row) { return "<p>" + escapeHtml(row) + "</p>"; }).join("") + "</section>";
    }
    return "<article class=\"document brief\"><header class=\"opening\"><p class=\"kicker\">After the checklist</p><h1>" + escapeHtml(brief.title || "Marketing plan") + "</h1><p class=\"meta\">" + escapeHtml((brief.niche && brief.niche.addon) || "") + " · " + escapeHtml(brief.geography || "Place not stated") + "</p><p>" + escapeHtml(brief.pagesNote || "") + "</p></header><section><h2>Your goal</h2><p>" + escapeHtml(brief.goals) + "</p>" + (brief.constraints ? "<p>Limits you named: " + escapeHtml(brief.constraints) + "</p>" : "") + "</section>" + list("Where the plan supports your goal", brief.supports) + list("Where the plan challenges your goal", brief.challenges) + "<section><h2>Who to reach</h2><p>" + escapeHtml(brief.who || "") + "</p></section><section><h2>An unusual approach for this kind of business</h2><p>" + escapeHtml(brief.unusual || "") + "</p></section><section><h2>Channels</h2><p>" + escapeHtml(brief.channels || "") + "</p></section><section><h2>What to say</h2><p>" + escapeHtml(brief.message || "") + "</p></section>" + list("The order of the month", brief.month || brief.how) + "</article>";
  }

  function kitHtml(kit) {
    const drafts = (kit.drafts || []).map(function (item) {
      const state = item.status === "approved" ? "Approved. Still waiting for a connected account before anything goes live." : item.status === "held" ? "Held. Nothing was sent or published." : "Draft. Waiting for your approval.";
      const body = escapeHtml(item.body).replace(/\n/g, "<br>");
      return "<article class=\"draft\" data-draft=\"" + escapeHtml(item.id) + "\"><h3>" + escapeHtml(item.title) + "</h3><p>" + body + "</p><p class=\"hint\">" + escapeHtml(state) + "</p></article>";
    }).join("");
    return "<article class=\"document kit\"><header class=\"opening\"><p class=\"kicker\">Monthly marketing kit</p><h1>" + escapeHtml(kit.title) + "</h1><p class=\"meta\">" + escapeHtml(kit.businessName) + " · " + escapeHtml(kit.geography) + "</p><p>" + escapeHtml(kit.approvalNote) + "</p><p>" + escapeHtml(kit.connectionsNote) + "</p></header><section><h2>Your goal</h2><p>" + escapeHtml(kit.goals) + "</p></section><section><h2>Unusual approach</h2><p>" + escapeHtml(kit.unusual) + "</p></section><section><h2>Drafts for this month</h2>" + drafts + "</section></article>";
  }

  return {
    PLAYBOOKS: PLAYBOOKS,
    KIT_JOBS: KIT_JOBS,
    playbook: playbook,
    bookFor: bookFor,
    planFrom: planFrom,
    kitFrom: kitFrom,
    approveDraft: approveDraft,
    planHtml: planHtml,
    kitHtml: kitHtml
  };
});
