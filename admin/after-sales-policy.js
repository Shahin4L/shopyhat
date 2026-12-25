// SHOPYHAT bilingual after-sales policy editor. Uses existing staff-guarded insert RLS.
export const POLICY_DEFAULTS = {
  "returns": {
    "en": "Notify SHOPYHAT within 24 hours of actually receiving your parcel if it is damaged, defective, incorrect or materially different from the confirmed order. This is a notification window, not a deadline to ship the parcel back.\n\nKeep the item unused and unwashed, with tags and packaging where reasonably possible. Photos or videos help verification; an unboxing video is not the sole accepted evidence.\n\nChange-of-mind returns are not normally accepted. Hidden defects and statutory consumer rights remain subject to applicable law.",
    "bn": "পণ্য হাতে পাওয়ার পর ক্ষতিগ্রস্ত, ত্রুটিপূর্ণ, ভুল বা অর্ডারের বিবরণের সঙ্গে উল্লেখযোগ্য অমিল থাকলে ২৪ ঘণ্টার মধ্যে SHOPYHAT-কে জানান। এটি অভিযোগ জানানোর সময়সীমা, পণ্য ফেরত পাঠানোর নয়।\n\nসম্ভব হলে পণ্য অব্যবহৃত ও না ধোয়া অবস্থায় ট্যাগ ও প্যাকেটসহ রাখুন। ছবি বা ভিডিও যাচাইয়ে সহায়ক; আনবক্সিং ভিডিও একমাত্র গ্রহণযোগ্য প্রমাণ নয়।\n\nশুধু মত পরিবর্তনের কারণে সাধারণত ফেরত গ্রহণ করা হয় না। লুকানো ত্রুটি ও আইনগত ভোক্তা অধিকার প্রযোজ্য আইন অনুযায়ী বহাল থাকবে।"
  },
  "exchange": {
    "en": "Eligible incorrect or defective items may be exchanged subject to verification and stock. Customer-selected size or colour changes require prior approval; applicable charges and price differences are disclosed before agreement.\n\nIf an eligible replacement is unavailable, an applicable refund will be offered. Used or altered items are generally excluded unless statutory rights apply.",
    "bn": "ভুল বা ত্রুটিপূর্ণ পণ্য যাচাই ও স্টক সাপেক্ষে পরিবর্তন করা যাবে। ক্রেতার নির্বাচিত সাইজ বা রং পরিবর্তনে পূর্বানুমোদন প্রয়োজন; প্রযোজ্য চার্জ ও মূল্যের পার্থক্য আগে জানানো হবে।\n\nযোগ্য বিকল্প পণ্য না থাকলে প্রযোজ্য মূল্য ফেরতের ব্যবস্থা করা হবে। আইনগত অধিকার প্রযোজ্য না হলে ব্যবহৃত বা পরিবর্তিত পণ্য সাধারণত গ্রহণযোগ্য নয়।"
  },
  "process": {
    "en": "Contact customer support with your order number, registered phone number and issue details. Our team will acknowledge and review the complaint within 72 hours and provide return instructions. Do not send the parcel before receiving instructions.",
    "bn": "অর্ডার নম্বর, নিবন্ধিত ফোন নম্বর ও সমস্যার বিবরণসহ কাস্টমার সাপোর্টে যোগাযোগ করুন। আমাদের টিম ৭২ ঘণ্টার মধ্যে অভিযোগ গ্রহণ ও পর্যালোচনা করে ফেরতের নির্দেশনা জানাবে। নির্দেশনা পাওয়ার আগে পার্সেল পাঠাবেন না।"
  },
  "delivery": {
    "en": "SHOPYHAT bears applicable return and replacement delivery charges for verified seller errors. Any customer-preference exchange charges require prior agreement.\n\nReturns should use the courier that delivered the original order. An alternative courier may be agreed with SHOPYHAT before dispatch.",
    "bn": "বিক্রেতার যাচাইকৃত ভুলে প্রযোজ্য ফেরত ও প্রতিস্থাপন ডেলিভারি চার্জ SHOPYHAT বহন করবে। ক্রেতার পছন্দ পরিবর্তনের চার্জ পূর্বসম্মত হতে হবে।\n\nযে কুরিয়ারে মূল অর্ডার সরবরাহ করা হয়েছে, সেই কুরিয়ারেই পণ্য ফেরত পাঠাতে হবে। বিকল্প কুরিয়ার ব্যবহারের আগে SHOPYHAT-এর সঙ্গে আলোচনা করে সম্মতি নিতে হবে।"
  },
  "refund": {
    "en": "Approved refunds are processed within 3–7 working days after approval, subject to any earlier mandatory legal deadline. Approval and inspection must not be used to delay a statutory refund.\n\nFor advance payments, failure to deliver within the agreed time requires a full refund through the original payment method within the applicable 10-day period from payment, excluding payment-provider processing time, with legally required charges borne by SHOPYHAT. Where a shorter statutory deadline applies, it takes priority.\n\nCOD refunds use a verified, mutually agreed method such as bKash or Nagad where lawful. Refund amount and payment reference will be communicated; never share PIN or OTP.",
    "bn": "অনুমোদিত রিফান্ড অনুমোদনের পর ৩–৭ কার্যদিবসের মধ্যে প্রক্রিয়া করা হবে; আইনে নির্ধারিত কম সময়সীমা থাকলে তা প্রযোজ্য। অনুমোদন বা পরিদর্শনের মাধ্যমে আইনগত রিফান্ড বিলম্বিত করা হবে না।\n\nঅগ্রিম মূল্য পরিশোধের পর নির্ধারিত সময়ে পণ্য সরবরাহে ব্যর্থ হলে প্রযোজ্য ক্ষেত্রে পরিশোধের তারিখ থেকে ১০ দিনের মধ্যে (পেমেন্ট সেবাদাতার প্রক্রিয়াকরণের সময় বাদে) একই মাধ্যমে সম্পূর্ণ অর্থ ফেরত দেওয়া হবে এবং আইন অনুযায়ী চার্জ SHOPYHAT বহন করবে। আরও কম আইনগত সময়সীমা থাকলে সেটিই অগ্রাধিকার পাবে।\n\nক্যাশ অন ডেলিভারির রিফান্ড আইনসম্মতভাবে যাচাইকৃত ও উভয় পক্ষের সম্মত বিকাশ বা নগদের মাধ্যমে দেওয়া হবে। ফেরতের পরিমাণ ও লেনদেন রেফারেন্স জানানো হবে; পিন বা ওটিপি শেয়ার করবেন না।"
  }
};
Object.assign(POLICY_DEFAULTS, {
  "terms": {
    "en": "SHOPYHAT is a Bangladesh-focused online fashion store. These Terms apply to shoppers using our storefront and ordering directly from SHOPYHAT. Separate reseller, courier and business integration agreements may apply to those services. The seller's identity, item description, price, available stock, delivery fee and applicable conditions should be disclosed before checkout. Do not treat an unconfirmed order or a payment reference as a confirmed sale.\n\nProvide accurate order, contact and delivery details, use the service lawfully, and do not misuse accounts, coupons, systems or other customers' information. SHOPYHAT may check stock and contact you to confirm an order; it must not apply an undisclosed charge or replace the ordered item without consent. Product photographs may vary slightly with lighting and screen settings, but the product must conform to its advertised material characteristics.\n\nCheck the final payable amount and any delivery charges before placing an order. Availability, pricing, promotion eligibility and dispatch estimates should be stated transparently. In case of a material listing error, SHOPYHAT will contact you and offer a lawful correction or cancellation and, where applicable, refund; we will not insist on a higher price after you have already paid without your consent.\n\nOrders, payment, delivery, cancellation, returns, exchanges, refunds and complaints are governed by the relevant published policies and mandatory Bangladesh law. Third-party courier delays do not remove SHOPYHAT's non-excludable obligations. Nothing limits statutory consumer rights or access to the competent consumer protection authority or courts.\n\nSHOPYHAT's original brand assets, photographs and text are protected to the extent permitted by law. You may not use them commercially without permission. We may update these Terms prospectively and will publish the updated version and effective date; changes do not retrospectively remove rights under an accepted order. For assistance, use the Contact SHOPYHAT link on this page.",
    "bn": "SHOPYHAT বাংলাদেশভিত্তিক একটি অনলাইন ফ্যাশন স্টোর। এই শর্তাবলি SHOPYHAT থেকে সরাসরি কেনাকাটাকারী গ্রাহকদের জন্য প্রযোজ্য। রিসেলার, কুরিয়ার ও ব্যবসায়িক API সেবার জন্য পৃথক চুক্তি প্রযোজ্য হতে পারে। অর্ডারের আগে বিক্রেতার পরিচয়, পণ্যের বিবরণ, মূল্য, স্টক, ডেলিভারি চার্জ এবং প্রযোজ্য শর্ত স্পষ্টভাবে জানানো হবে। অর্ডার বা পেমেন্টের রেফারেন্স পাওয়া মানেই অর্ডার নিশ্চিত হওয়া নয়।\n\nঅর্ডার, ফোন নম্বর ও ডেলিভারির সঠিক তথ্য দিন; অ্যাকাউন্ট, কুপন, সিস্টেম বা অন্য গ্রাহকের তথ্যের অপব্যবহার করবেন না। SHOPYHAT স্টক যাচাই করে অর্ডার নিশ্চিত করতে যোগাযোগ করতে পারে। গ্রাহকের সম্মতি ছাড়া অপ্রকাশিত চার্জ যোগ বা অর্ডারকৃত পণ্য পরিবর্তন করা হবে না। আলো ও স্ক্রিনভেদে ছবির রং সামান্য ভিন্ন হতে পারে, তবে পণ্য বিজ্ঞাপনে বর্ণিত গুরুত্বপূর্ণ বৈশিষ্ট্যের সঙ্গে মিলতে হবে।\n\nঅর্ডারের আগে মোট মূল্য, ছাড়ের শর্ত ও ডেলিভারি চার্জ যাচাই করুন। মূল্য, স্টক ও সম্ভাব্য ডেলিভারি সময় স্বচ্ছভাবে জানানো হবে। পণ্যের তথ্য বা মূল্যে গুরুত্বপূর্ণ ভুল থাকলে SHOPYHAT গ্রাহকের সঙ্গে যোগাযোগ করে আইনসম্মত সংশোধন অথবা অর্ডার বাতিল ও প্রযোজ্য অর্থ ফেরতের ব্যবস্থা করবে। সম্মতি ছাড়া মূল্য বাড়িয়ে আগে পরিশোধিত অর্ডার সম্পন্ন করতে গ্রাহককে বাধ্য করা হবে না।\n\nঅর্ডার, পেমেন্ট, ডেলিভারি, বাতিল, ফেরত, পরিবর্তন, রিফান্ড ও অভিযোগের ক্ষেত্রে সংশ্লিষ্ট প্রকাশিত নীতি এবং বাংলাদেশের বাধ্যতামূলক আইন প্রযোজ্য। কুরিয়ার প্রতিষ্ঠান ব্যবহার করলেও SHOPYHAT-এর আইনগত দায়িত্ব থেকে অব্যাহতি হয় না। আইনগত ভোক্তা অধিকার, অভিযোগ দাখিল বা আদালতের আশ্রয় নেওয়ার অধিকার সীমিত হবে না।\n\nSHOPYHAT-এর নিজস্ব ব্র্যান্ড, ছবি ও লেখার বাণিজ্যিক ব্যবহার অনুমতি ছাড়া করা যাবে না। নতুন শর্ত ও কার্যকর হওয়ার তারিখ প্রকাশ করা হবে এবং পরিবর্তন ভবিষ্যতের অর্ডারে প্রযোজ্য হবে; আগের নিশ্চিত অর্ডারের অধিকার বাতিল হবে না। সহায়তার জন্য এই পেজের Contact SHOPYHAT লিংকে যোগাযোগ করুন।"
  },
  "privacy": {
    "en": "We collect information necessary for shopping and support, including name, phone number, optional email, delivery address, selected products, order and payment-status references, and messages you send. Where enabled, customer and reseller accounts also involve authentication and account activity information. Payment PINs, OTPs and card secrets must never be supplied to SHOPYHAT support.\n\nWe process information to create and fulfil orders, verify payments where applicable, coordinate courier delivery, manage accounts and complaints, prevent fraud, fulfil legal recordkeeping duties and improve the service. We do not sell customer personal data. We share only relevant information with service providers such as courier, hosting, authentication and payments providers, and with competent authorities when legally required; any marketing use should follow applicable notice and choice requirements.\n\nWe use necessary site storage and, where applicable, optional analytics or preference cookies under the site's cookie controls. We apply access controls and reasonable technical and organisational safeguards, but no online service can guarantee absolute security.\n\nPersonal data is retained only for legitimate operational and legally required periods and is then deleted or de-identified when appropriate. Contact SHOPYHAT to request access, correction, withdrawal of optional consent or deletion where applicable; some transaction records must be kept under law. The applicable Bangladesh data protection and consumer laws take precedence over any contrary statement.",
    "bn": "কেনাকাটা ও গ্রাহকসেবা দেওয়ার জন্য প্রয়োজনীয় নাম, ফোন নম্বর, ঐচ্ছিক ইমেইল, ডেলিভারি ঠিকানা, পণ্যের বিবরণ, অর্ডার ও পেমেন্ট-স্ট্যাটাস রেফারেন্স এবং গ্রাহকের পাঠানো বার্তা সংগ্রহ করা হয়। চালু থাকলে গ্রাহক ও রিসেলার অ্যাকাউন্টের লগইন ও ব্যবহারসংক্রান্ত তথ্যও প্রক্রিয়াকরণ হয়। SHOPYHAT সাপোর্টকে কখনো পিন, ওটিপি বা কার্ডের গোপন তথ্য দেবেন না।\n\nঅর্ডার গ্রহণ ও সরবরাহ, প্রযোজ্য ক্ষেত্রে পেমেন্ট যাচাই, কুরিয়ার ব্যবস্থাপনা, অ্যাকাউন্ট ও অভিযোগ পরিচালনা, প্রতারণা প্রতিরোধ, আইনগত রেকর্ড সংরক্ষণ ও সেবার উন্নয়নে তথ্য ব্যবহার করা হয়। গ্রাহকের ব্যক্তিগত তথ্য বিক্রি করা হয় না। প্রয়োজন অনুযায়ী কুরিয়ার, হোস্টিং, লগইন ও পেমেন্ট সেবাদাতার সঙ্গে সীমিত তথ্য শেয়ার করা হতে পারে; আইনি বাধ্যবাধকতায় উপযুক্ত কর্তৃপক্ষকে তথ্য দিতে হতে পারে। বিপণনের ক্ষেত্রে প্রযোজ্য নোটিশ ও সম্মতির নিয়ম মানা হবে।\n\nওয়েবসাইট পরিচালনার জন্য প্রয়োজনীয় স্টোরেজ এবং প্রযোজ্য ক্ষেত্রে কুকি সেটিংস অনুযায়ী ঐচ্ছিক অ্যানালিটিক্স বা পছন্দসংক্রান্ত কুকি ব্যবহার করা হয়। তথ্য সুরক্ষায় যুক্তিসংগত কারিগরি ও ব্যবস্থাপনাগত ব্যবস্থা নেওয়া হয়, তবে অনলাইনে শতভাগ নিরাপত্তার নিশ্চয়তা দেওয়া যায় না।\n\nব্যক্তিগত তথ্য প্রয়োজনীয় ব্যবসায়িক ও আইনগত মেয়াদ পর্যন্ত সংরক্ষণ করে প্রযোজ্য ক্ষেত্রে মুছে ফেলা বা পরিচয়বিহীন করা হয়। তথ্য দেখা, সংশোধন, ঐচ্ছিক সম্মতি প্রত্যাহার বা আইনসম্মতভাবে মুছে ফেলার অনুরোধ করতে SHOPYHAT-এ যোগাযোগ করুন; কিছু লেনদেনের রেকর্ড আইন অনুযায়ী রাখতে হতে পারে। বাংলাদেশের প্রযোজ্য তথ্যসুরক্ষা ও ভোক্তা আইন এই নীতির ওপর অগ্রাধিকার পাবে।"
  },
  "shipping": {
    "en": "Available stock, delivery area, delivery charges, and expected handover or delivery dates should be shown before checkout. A reachable phone number and accurate delivery address are necessary. SHOPYHAT will provide order status and, where available, courier tracking details.\n\nFor orders paid in full in advance, applicable Bangladesh digital commerce rules generally require delivery within five days when the buyer and seller are in the same city, or ten days when they are in different cities or villages, subject to lawful exceptions. Estimates or courier delays cannot displace mandatory deadlines. If delivery cannot be made on time, SHOPYHAT will contact you and arrange the legally applicable solution, including a refund when required.\n\nInspect your parcel when possible and report a wrong, damaged or missing item promptly. Return shipping and exchange charges are governed by the Return/Exchange policies. For a verified seller error, SHOPYHAT bears the applicable return or replacement delivery cost.",
    "bn": "চেকআউটের আগে স্টক, ডেলিভারির এলাকা, চার্জ এবং সম্ভাব্য পণ্য হস্তান্তর বা পৌঁছানোর সময় জানানো হবে। সচল ফোন নম্বর ও সঠিক ঠিকানা দিতে হবে। SHOPYHAT অর্ডারের অবস্থা এবং পাওয়া গেলে কুরিয়ার ট্র্যাকিং তথ্য জানাবে।\n\nসম্পূর্ণ অগ্রিম মূল্য পরিশোধিত অর্ডারে বাংলাদেশের প্রযোজ্য ডিজিটাল কমার্স বিধান অনুযায়ী সাধারণভাবে একই শহরে ক্রেতা-বিক্রেতা থাকলে ৫ দিনের এবং ভিন্ন শহর বা গ্রামে থাকলে ১০ দিনের মধ্যে পণ্য সরবরাহ করতে হয়; আইনসম্মত ব্যতিক্রম থাকলে তা প্রযোজ্য। কেবল আনুমানিক সময় বা কুরিয়ারের বিলম্ব দিয়ে বাধ্যতামূলক সময়সীমা পরিবর্তন করা যাবে না। নির্ধারিত সময়ে সরবরাহ সম্ভব না হলে SHOPYHAT গ্রাহককে জানিয়ে প্রযোজ্য সমাধান ও প্রয়োজনীয় রিফান্ডের ব্যবস্থা করবে।\n\nসম্ভব হলে পার্সেল বুঝে দেখুন এবং ভুল, ক্ষতিগ্রস্ত বা অসম্পূর্ণ পণ্য পেলে দ্রুত জানান। রিটার্ন বা এক্সচেঞ্জের ডেলিভারি চার্জ সংশ্লিষ্ট নীতিমালা অনুযায়ী নির্ধারিত হবে। বিক্রেতার যাচাইকৃত ভুলের কারণে ফেরত বা প্রতিস্থাপনে প্রযোজ্য চার্জ SHOPYHAT বহন করবে।"
  },
  "cancellation": {
    "en": "Request cancellation promptly through customer support with your order number. Before dispatch, SHOPYHAT will verify and process eligible cancellations. Once dispatched, cancellation may require parcel return or delivery coordination; this does not restrict mandatory rights or refunds.\n\nWhere an item is unavailable, incorrectly described, or cannot lawfully be delivered within the required timeframe, SHOPYHAT will disclose the issue and provide the applicable cancellation/refund option. No substitution, store credit or alternative purchase is compulsory. Prepaid refunds follow the original payment route and mandatory legal time limits.",
    "bn": "অর্ডার বাতিল করতে অর্ডার নম্বরসহ দ্রুত কাস্টমার সাপোর্টে যোগাযোগ করুন। পাঠানোর আগে যাচাই করে যোগ্য অর্ডার বাতিল করা হবে। পাঠানোর পর পার্সেল ফেরত বা কুরিয়ার সমন্বয়ের প্রয়োজন হতে পারে; এতে আইনগত বাতিল বা রিফান্ডের অধিকার সীমিত হবে না।\n\nপণ্য অনুপলব্ধ, বিজ্ঞাপনের সঙ্গে উল্লেখযোগ্য অমিল কিংবা আইনানুগ সময়ের মধ্যে সরবরাহ অসম্ভব হলে SHOPYHAT বিষয়টি জানিয়ে প্রযোজ্য বাতিল ও অর্থ ফেরতের ব্যবস্থা করবে। বিকল্প পণ্য, স্টোর ক্রেডিট বা অন্য কেনাকাটায় গ্রাহককে বাধ্য করা যাবে না। অগ্রিম পেমেন্ট একই মাধ্যমে ও আইনগত সময়সীমা অনুযায়ী ফেরত দেওয়া হবে।"
  },
  "payment": {
    "en": "The accepted payment methods and full price including any delivery fee are displayed before order submission. Cash on delivery is payable according to the confirmed order terms. Where bKash or Nagad advance payments are enabled, transaction IDs and sender details may need secure verification; a payment reference alone does not prove the merchant has received the funds. Do not provide PIN, OTP or authentication passwords.\n\nAny advance collection must follow Bangladesh's applicable digital commerce and payment rules, including restrictions on advance payment for items not ready to hand over and any relevant escrow requirements. Do not make an off-platform payment to an unknown number. If a required refund is triggered, the original payment method and the shorter applicable statutory deadline take precedence.",
    "bn": "অর্ডার দেওয়ার আগে অনুমোদিত পেমেন্ট পদ্ধতি, পণ্যের মোট দাম ও ডেলিভারি চার্জ দেখানো হবে। ক্যাশ অন ডেলিভারিতে নিশ্চিত অর্ডারের শর্ত অনুযায়ী মূল্য দিন। বিকাশ বা নগদে অগ্রিম পেমেন্ট চালু থাকলে লেনদেনের নম্বর ও প্রেরকের তথ্য নিরাপদভাবে যাচাই করা হতে পারে; শুধু ট্রানজেকশন নম্বর থাকলেই টাকা পাওয়া নিশ্চিত হয় না। পিন, ওটিপি বা পাসওয়ার্ড দেবেন না।\n\nঅগ্রিম মূল্য গ্রহণের ক্ষেত্রে বাংলাদেশের প্রযোজ্য ডিজিটাল কমার্স ও পেমেন্টবিধি মানতে হবে; সরবরাহের জন্য প্রস্তুত নয় এমন পণ্যে অগ্রিম নেওয়ার সীমা এবং প্রযোজ্য এসক্রো শর্ত এতে অন্তর্ভুক্ত। অপরিচিত নম্বরে ওয়েবসাইটের বাইরে অর্থ পাঠাবেন না। রিফান্ড প্রযোজ্য হলে মূল পেমেন্ট মাধ্যম ও কম সময়ের বাধ্যতামূলক আইনগত সময়সীমা অগ্রাধিকার পাবে।"
  }
});

const KEYS = ["terms","privacy","returns","exchange","refund","shipping","cancellation","payment","process","delivery"];
const TITLES = {returns:"Return Policy",exchange:"Exchange Policy",process:"How to request",delivery:"Return delivery charges",refund:"Refund Policy"};
Object.assign(TITLES,{"terms":"Terms & Conditions","privacy":"Privacy Policy","shipping":"Delivery & Shipping Policy","cancellation":"Cancellation Policy","payment":"Payment Policy"});
const DRAFT_KEY = "shopyhat-policy-draft-v1";
export function setupAfterSalesPolicyEditor({settings,getPolicy,notify}){
  const wrap=document.createElement("section");
  wrap.style.cssText="border:1px solid #dfd2bd;border-radius:14px;padding:16px;max-width:900px;display:grid;gap:12px";
  wrap.innerHTML='<h3 style="margin:0">Bilingual customer policy editor</h3><p class="muted">Edit English and বাংলা text. Separate paragraphs with an empty line. Save draft locally, preview both languages, then use Publish new policy version above to publish to customers.</p><div id="asEditorFields"></div><div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn" type="button" id="asSaveDraft">Save draft on this device</button><button class="btn" type="button" id="asRestoreDraft">Restore draft</button><button class="btn" type="button" id="asPreviewButton">Preview EN / বাংলা</button></div><div id="asPolicyPreview" role="region" aria-label="Bilingual policy preview" hidden></div>';
  settings.append(wrap);
  const fields=wrap.querySelector("#asEditorFields");const nav=document.createElement("select");nav.setAttribute("aria-label","Select policy to edit");for(const key of KEYS)nav.add(new Option(TITLES[key],key));fields.before(nav);nav.onchange=()=>{for(const g of fields.children)g.hidden=g.dataset.key!==nav.value;};
  for(const key of KEYS){
    const group=document.createElement("fieldset");group.style.cssText="border:1px solid #ddd;border-radius:10px;margin:12px 0;padding:12px";
    group.dataset.key=key;group.hidden=key!==KEYS[0];const legend=document.createElement("legend");legend.textContent=TITLES[key];group.append(legend);
    for(const lang of ["en","bn"]){
      const label=document.createElement("label");label.style.cssText="display:block;margin:8px 0";
      label.textContent=lang==="bn"?"বাংলা":"English";
      const textarea=document.createElement("textarea");textarea.dataset.policyKey=key;textarea.dataset.lang=lang;textarea.rows=5;textarea.maxLength=7000;textarea.required=true;textarea.style.cssText="display:block;width:100%;box-sizing:border-box;margin-top:5px";
      label.append(textarea);group.append(label);
    }
    fields.append(group);
  }
  const inputs=[...fields.querySelectorAll("textarea")];
  const getValues=()=>{
    const output={};
    for(const key of KEYS)output[key]={en:"",bn:""};
    for(const input of inputs)output[input.dataset.policyKey][input.dataset.lang]=input.value.trim();
    return output;
  };
  const applyValues=values=>{
    for(const input of inputs)input.value=String(values?.[input.dataset.policyKey]?.[input.dataset.lang]||POLICY_DEFAULTS[input.dataset.policyKey][input.dataset.lang]);
  };
  function load(policy){applyValues(policy?.content?.sections||POLICY_DEFAULTS);wrap.dataset.version=String(policy?.version||"");}
  function content(){
    const sections=getValues();
    for(const key of KEYS)for(const lang of ["en","bn"]){
      const v=sections[key][lang];
      if(v.length<15)throw Error("Both languages are required for "+TITLES[key]);
      if(v.length>7000)throw Error("Policy section is too long");
    }
    const policy=getPolicy();
    if(!policy)throw Error("Load current policy before publishing");
    return {...(policy.content||{}),sections};
  }
  function preview(){
    const values=getValues(),host=wrap.querySelector("#asPolicyPreview");host.replaceChildren();host.hidden=false;
    for(const key of KEYS){
      const card=document.createElement("article");card.style.cssText="border-top:1px solid #ddd;padding:12px 0";
      const h=document.createElement("h4");h.textContent=TITLES[key];card.append(h);
      for(const lang of ["en","bn"]){
        const heading=document.createElement("strong");heading.textContent=lang==="bn"?"বাংলা":"English";card.append(heading);
        const p=document.createElement("p");p.style.whiteSpace="pre-wrap";p.textContent=values[key][lang];card.append(p);
      }
      host.append(card);
    }
    host.scrollIntoView({behavior:"smooth",block:"nearest"});
  }
  wrap.querySelector("#asPreviewButton").onclick=preview;
  wrap.querySelector("#asSaveDraft").onclick=()=>{
    try{localStorage.setItem(DRAFT_KEY,JSON.stringify({baseVersion:getPolicy()?.version,sections:getValues()}));notify("Draft saved on this device. Not yet published.");}
    catch(e){notify("Could not save local draft: "+e.message,true);}
  };
  wrap.querySelector("#asRestoreDraft").onclick=()=>{
    try{const v=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null");if(!v?.sections)throw Error("No saved draft");applyValues(v.sections);notify("Draft restored. Preview before publishing.");}
    catch(e){notify(e.message,true);}
  };
  function published(){try{localStorage.removeItem(DRAFT_KEY)}catch{}}
  return {load,content,published};
}
