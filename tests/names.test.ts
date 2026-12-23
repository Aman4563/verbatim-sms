/**
 * A second list of every name and how it is written in Hindi, kept apart from the code. The test fails for a name
 * that isn't here. So nobody can swap two Hindi names, or add a well-known person, without a second
 * look. Before adding a person or an invented firm here, make sure that nobody well known has the name.
 */
import { describe, expect, test } from "vitest";
import { BANKS, EMPLOYERS, type Named, PEOPLE, PLACES, SHOPS } from "../src/messages/values.ts";

const PEOPLE_HERE = `
Tarun Beniwal = तरुण बेनीवाल
Shalini Barve = शालिनी बर्वे
Imtiyaz Qazi = इम्तियाज काजी
Devika Unnithan = देविका उन्नीतन
Harjot Sandhu = हरजोत संधू
Pallavi Tamhane = पल्लवी ताम्हणे
Mukesh Dabgar = मुकेश डबगर
Farida Contractor = फरीदा कॉन्ट्रैक्टर
Subhash Mondal = सुभाष मंडल
Rekha Dhanuka = रेखा धानुका
Gautam Hegde = गौतम हेगड़े
Nirmala Toppo = निर्मला टोप्पो
Ashwin Pillai = अश्विन पिल्लई
Kavita Bhadauria = कविता भदौरिया
Joseph Lobo = जोसेफ लोबो
Meenakshi Vaidhya = मीनाक्षी वैद्य
Yogesh Tandel = योगेश तांडेल
Parveen Siddiqa = परवीन सिद्दीका
Dinesh Chhabra = दिनेश छाबड़ा
Lalita Meher = ललिता मेहर`;

const EMPLOYERS_HERE = `
Nilgiri Softworks Pvt Ltd
Sahyadri Auto Components
Ujjwal Packaging LLP
Kaveri Loom Textiles
Bluepeak Logistics
Navdeep Engineering Works
Triveni Agro Foods`;

const PLACES_HERE = `
Kothrud = कोथरूड
Gomti Nagar = गोमती नगर
Jayanagar = जयनगर
Salt Lake = साल्ट लेक
Vaishali Nagar = वैशाली नगर
Karol Bagh = करोल बाग
Adyar = अड्यार
Boring Road = बोरिंग रोड`;

const SHOPS_HERE = `
Swiggy = स्विगी
Zomato = जोमैटो
Domino's Pizza = डोमिनोज पिज्जा = Domino's
Cafe Coffee Day = कैफे कॉफी डे = Café Coffee Day
Haldiram's = हल्दीराम
Annapurna Tiffin Centre = अन्नपूर्णा टिफिन सेंटर
Green Chilli Restaurant = ग्रीन चिली रेस्टोरेंट
Laxmi Sweets and Farsan = लक्ष्मी स्वीट्स एंड फरसाण
Blinkit = ब्लिंकिट
Zepto = जेप्टो
BigBasket = बिगबास्केट
DMart = डीमार्ट
Reliance Fresh = रिलायंस फ्रेश
Shree Ganesh Kirana = श्री गणेश किराना
Janta Provision Store = जनता प्रोविजन स्टोर
Sai Krupa Vegetables = साई कृपा वेजिटेबल्स
Amazon = अमेजन
Flipkart = फ्लिपकार्ट
Myntra = मिंत्रा
Croma = क्रोमा
Decathlon = डेकाथलॉन
Lenskart = लेंसकार्ट
Nykaa = नायका
New Bharat Electricals = न्यू भारत इलेक्ट्रिकल्स
Roopkala Sarees = रूपकला साड़ीज
IRCTC = आईआरसीटीसी
Uber = उबर
Ola Cabs = ओला कैब्स = Ola
MakeMyTrip = मेकमायट्रिप
redBus = रेडबस
IndiGo = इंडिगो
Indian Oil = इंडियन ऑयल = IndianOil
Apollo Pharmacy = अपोलो फार्मेसी
Highway Star Fuels = हाईवे स्टार फ्यूल्स
Trends = ट्रेंड्स
Anand Medical and General = आनंद मेडिकल एंड जनरल
PVR Inox = पीवीआर आइनॉक्स
More Supermarket = मोर सुपरमार्केट = More
Tata Power = टाटा पावर
BESCOM = बेसकॉम
MSEDCL = एमएसईडीसीएल
Torrent Power = टोरेंट पावर
Mahanagar Gas = महानगर गैस
Airtel Postpaid = एयरटेल पोस्टपेड = Airtel
Indane Gas = इंडेन गैस = Indane
ACT Fibernet = एसीटी फाइबरनेट = ACT
Jio Fiber = जियो फाइबर = JioFiber
Netflix = नेटफ्लिक्स
Spotify = स्पॉटिफाई
JioHotstar = जियोहॉटस्टार
YouTube Premium = यूट्यूब प्रीमियम = YouTube
Sony LIV = सोनी लिव
Audible = ऑडिबल
Bajaj Finance = बजाज फाइनेंस
Tata Capital = टाटा कैपिटल
Muthoot Finance = मुथूट फाइनेंस
L&T Finance = एलएंडटी फाइनेंस
Shriram Finance = श्रीराम फाइनेंस`;

const BANKS_HERE = `
AU Small Finance Bank = एयू स्मॉल फाइनेंस बैंक
Axis Bank = एक्सिस बैंक
Bandhan Bank = बंधन बैंक
Bank of Baroda = बैंक ऑफ बड़ौदा
Bank of India = बैंक ऑफ इंडिया
Bank of Maharashtra = बैंक ऑफ महाराष्ट्र
Canara Bank = केनरा बैंक
Central Bank of India = सेंट्रल बैंक ऑफ इंडिया
City Union Bank = सिटी यूनियन बैंक
DCB Bank = डीसीबी बैंक
Federal Bank = फेडरल बैंक
HDFC Bank = एचडीएफसी बैंक
ICICI Bank = आईसीआईसीआई बैंक
IDBI Bank = आईडीबीआई बैंक
IDFC FIRST Bank = आईडीएफसी फर्स्ट बैंक
Indian Bank = इंडियन बैंक
Indian Overseas Bank = इंडियन ओवरसीज बैंक
IndusInd Bank = इंडसइंड बैंक
J&K Bank = जेएंडके बैंक
Karnataka Bank = कर्नाटक बैंक
Karur Vysya Bank = करूर वैश्य बैंक
Kotak Mahindra Bank = कोटक महिंद्रा बैंक
Punjab & Sind Bank = पंजाब एंड सिंध बैंक
Punjab National Bank = पंजाब नेशनल बैंक
RBL Bank = आरबीएल बैंक
South Indian Bank = साउथ इंडियन बैंक
State Bank of India = भारतीय स्टेट बैंक
UCO Bank = यूको बैंक
Union Bank of India = यूनियन बैंक ऑफ इंडिया
Yes Bank = यस बैंक`;

const lines = (text: string) => new Set(text.normalize("NFC").trim().split("\n"));
const written = (items: readonly Named[]) =>
  new Set(
    items.map(({ name, hi, also = [] }) =>
      [name, ...(hi === undefined ? [] : [hi]), ...also].join(" = ").normalize("NFC"),
    ),
  );

describe("every name is in the list kept apart", () => {
  test.each<[string, readonly Named[], string]>([
    ["people", PEOPLE, PEOPLE_HERE],
    ["employers", EMPLOYERS, EMPLOYERS_HERE],
    ["places", PLACES, PLACES_HERE],
    ["shops", Object.values(SHOPS).flatMap(({ shops }): Named[] => [...shops]), SHOPS_HERE],
    ["banks", BANKS, BANKS_HERE],
  ])("%s", (_, items, here) => {
    expect(written(items)).toEqual(lines(here));
  });
});
