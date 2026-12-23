/**
 * One message of every family with its right answer, written separately from the text and not taken from
 * the built labels. If a wording or a value changes, read the new text and write its answer again.
 */
import { expect, test } from "vitest";
import { toPaise } from "../src/core/normalise.ts";
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

type Answer =
  | { text: string; direction: "none" }
  | {
      text: string;
      direction: "debit" | "credit";
      /** The words that say so. */
      says: string[];
      /** As it stands in the text, and in paise. */
      amount: [string, number];
      /** Every account or card of the reader, in ASCII digits. */
      account: string[];
      /** Every accepted name or payment ID. The last may be a Latin name that the text doesn't hold. */
      counterparty: string[];
    };

/** The first message of each family. */
const ANSWERS: Record<string, Answer> = {
  "en-upi-terse": {
    text: "UPI/Paid INR 493.00 to ANNAPURNA TIFFIN CENTRE frm A/c x5261, 12:19 12-01-26. RRN 601233626680. Dispute? Call 1800 000 0000 -Mahabank",
    direction: "debit",
    says: ["Paid"],
    amount: ["493.00", 49300],
    account: ["5261"],
    counterparty: ["ANNAPURNA TIFFIN CENTRE"],
  },
  "en-upi-lines": {
    text: "Money sent\nRs.2,190 to Joseph Lobo\nUPI ID: lobotest5477@okaxis\nFrom: Federal Bank *1455\n25 Jan, 8:06 am\nUPI txn 602560388888",
    direction: "debit",
    says: ["sent"],
    amount: ["2,190", 219000],
    account: ["1455"],
    counterparty: ["Joseph Lobo", "lobotest5477@okaxis"],
  },
  "en-upi-string": {
    text: "Dr. INR 1825.00 A/c ..221 03Mar26 11:18:55. UPI/DR/606272545891/DMART/dmarttest0778@axl/order. Bal INR 21,950.07CR. Bank of Baroda",
    direction: "debit",
    says: ["Dr."],
    amount: ["1825.00", 182500],
    account: ["221"],
    counterparty: ["DMART", "dmarttest0778@axl"],
  },
  "en-upi-qr": {
    text: "A/C X13 DEBITED 2903.50 ON 10/07 FOR UPI QR PYMT TO zeptotest1895@okicici. REPORT MISUSE AT 5346274594. UNION BANK",
    direction: "debit",
    says: ["DEBITED"],
    amount: ["2903.50", 290350],
    account: ["13"],
    counterparty: ["zeptotest1895@okicici"],
  },
  "en-upi-received": {
    text: "Tarun Beniwal sent you Rs 6,900.00 by UPI, credited to your Canara Bank account ending 2429. 6 May 2026, ref 612675335656",
    direction: "credit",
    says: ["sent you", "credited"],
    amount: ["6,900.00", 690000],
    account: ["2429"],
    counterparty: ["Tarun Beniwal"],
  },
  "en-upi-received-terse": {
    text: "Ac XX012 CR INR 5250.00 16/01/26 14:02 BY UPI FRM mdabgartest6403@axl REF:601682261232 CLR BAL:INR 52650.55 HDFC BANK",
    direction: "credit",
    says: ["CR"],
    amount: ["5250.00", 525000],
    account: ["012"],
    counterparty: ["mdabgartest6403@axl"],
  },
  "en-credit-card": {
    text: "Your HDFC Bank Credit Card (9494) was charged Rs. 9,427.00 by FLIPKART on 28/09/2026 09:00 hrs. Avl limit: Rs. 18,410.46. Something wrong? SMS HOTLIST 9494 to 5908931211",
    direction: "debit",
    says: ["charged"],
    amount: ["9,427.00", 942700],
    account: ["9494"],
    counterparty: ["FLIPKART"],
  },
  "en-debit-card-pos": {
    text: "Debit Card xx6735 used for Rs.755.01 @ APOLLO PHARMACY (POS), 10AUG26 20:56. Linked SB A/c xx4434 bal is Rs.45,695.85. Karnataka Bank",
    direction: "debit",
    says: ["used"],
    amount: ["755.01", 75501],
    account: ["6735", "4434"],
    counterparty: ["APOLLO PHARMACY"],
  },
  "en-card-lines": {
    text: "Spent: INR 8,288.60\nCard: Federal Bank xx8702\nAt: redBus\nOn: 01-Sep, 7:59 PM\nDon't recognise it? Lock the card in the app.",
    direction: "debit",
    says: ["Spent"],
    amount: ["8,288.60", 828860],
    account: ["8702"],
    counterparty: ["redBus"],
  },
  "en-card-online": {
    text: "Alert: e-com purchase 2026-01-10 22:47:46, merchant Roopkala Sarees, value Rs 16343.00, debited to card no. XXXX XXXX XXXX 2690. Queries 1800 000 0000. South Indian Bank",
    direction: "debit",
    says: ["debited"],
    amount: ["16343.00", 1634300],
    account: ["2690"],
    counterparty: ["Roopkala Sarees"],
  },
  "en-atm": {
    text: "Rs 5,000 cash withdrawn, Jayanagar ATM, 21 Feb 18:16. A/c **2423 now at Rs 85,300.40. Cash not dispensed? Call 1800 000 0000. Bandhan Bank",
    direction: "debit",
    says: ["withdrawn"],
    amount: ["5,000", 500000],
    account: ["2423"],
    counterparty: [],
  },
  "en-atm-terse": {
    text: "UCO BANK 16-08-2026 13:41 ATM WDL RS8500.00 A/C XXXXXX9912 CARD XX3983 SEQ 968459 BAL RS31661.05",
    direction: "debit",
    says: ["WDL"],
    amount: ["8500.00", 850000],
    account: ["9912", "3983"],
    counterparty: [],
  },
  "en-neft-out": {
    text: "Dear Customer, NEFT for Rs.36,937.00 favouring NAVDEEP ENGINEERING WORKS has been processed and your A/c No. XXXXXXXX3480 debited on 23-Jan-2026. UTR: N02326221735084. The receiving bank normally credits within 2 hrs. Bank of India",
    direction: "debit",
    says: ["debited"],
    amount: ["36,937.00", 3693700],
    account: ["3480"],
    counterparty: ["NAVDEEP ENGINEERING WORKS"],
  },
  "en-imps-out": {
    text: "IMPS 608067408990: INR 19,950.00 debited from DCB Bank a/c -6878 and sent to Yogesh Tandel, a/c -3622, at 11:37 on 21/03/26.",
    direction: "debit",
    says: ["debited"],
    amount: ["19,950.00", 1995000],
    account: ["6878"],
    counterparty: ["Yogesh Tandel"],
  },
  "en-imps-in": {
    text: "Rs7,650 recd in a/c X51 thru IMPS. Sender NIRMALA TOPPO. 16.12.26 17:44. RRN 635077035427. Thx, Union Bank",
    direction: "credit",
    says: ["recd"],
    amount: ["7,650", 765000],
    account: ["51"],
    counterparty: ["NIRMALA TOPPO"],
  },
  "en-salary": {
    text: "Salary credit of Rs. 1,14,710.00 from Bluepeak Logistics for Mar 2026 posted to A/c XX6951 on 31/03/2026. Net available bal: Rs. 1,92,103.52. Union Bank of India",
    direction: "credit",
    says: ["credit"],
    amount: ["1,14,710.00", 11471000],
    account: ["6951"],
    counterparty: ["Bluepeak Logistics"],
  },
  "en-autopay-done": {
    text: "UPI AutoPay: Rs 599 debited for Spotify on 11 Mar. Mandate TQL9123832. To pause or cancel it, open the mandates page of your UPI app. ICICI Bank",
    direction: "debit",
    says: ["debited"],
    amount: ["599", 59900],
    account: [],
    counterparty: ["Spotify"],
  },
  "en-nach-emi": {
    text: "06/08/26 NACH-DR SHRIRAM FINANCE 22,017.00 A/c 8359 Clg bal 95,579.49 - Bandhan Bank",
    direction: "debit",
    says: ["DR"],
    amount: ["22,017.00", 2201700],
    account: ["8359"],
    counterparty: ["SHRIRAM FINANCE"],
  },
  "en-refund-card": {
    text: "Refund from Nykaa: Rs.4,652.00 credited to IOB Card 6143 on 07-12-26. This will show in your next statement.",
    direction: "credit",
    says: ["credited"],
    amount: ["4,652.00", 465200],
    account: ["6143"],
    counterparty: ["Nykaa"],
  },
  "en-reversal-done": {
    text: "Ref 627403789446: your UPI payment of 01 Oct did not go through, so INR 5,480.00 has been credited back to A/c XX1151. Bal INR 15,709.56. Sorry for the trouble. IDFC FIRST Bank",
    direction: "credit",
    says: ["credited back"],
    amount: ["5,480.00", 548000],
    account: ["1151"],
    counterparty: [],
  },
  "en-interest": {
    text: "SB int. for the qtr to 30-06-2026: Rs 2648.83 cr. in a/c XXXX4740. Mahabank",
    direction: "credit",
    says: ["cr."],
    amount: ["2648.83", 264883],
    account: ["4740"],
    counterparty: [],
  },
  "en-cheque": {
    text: "Chq 084015 drawn on your a/c XXX6009 for Rs.55,423/- in favour of Nilgiri Softworks Pvt Ltd was paid in clearing on 27-10-26. If you did not issue it, contact the branch today. South Indian Bank",
    direction: "debit",
    says: ["paid"],
    amount: ["55,423", 5542300],
    account: ["6009"],
    counterparty: ["Nilgiri Softworks Pvt Ltd"],
  },
  "en-cash-deposit": {
    text: "Cash Rs 24,500 deposited at our Boring Road branch, 23/11/2026. Slip no 419372. Account ending 9813 stands at Rs 80,118.29. - State Bank of India",
    direction: "credit",
    says: ["deposited"],
    amount: ["24,500", 2450000],
    account: ["9813"],
    counterparty: [],
  },
  "hg-upi-sent": {
    text: "Aapke Canara Bank a/c XX0904 se Rs.127.00 Haldiram's ko bheje gaye. UPI ref 628490886491, 11-10-26. Aapne nahi kiya? Turant 1800 000 0000 par call karein.",
    direction: "debit",
    says: ["bheje gaye"],
    amount: ["127.00", 12700],
    account: ["0904"],
    counterparty: ["Haldiram's"],
  },
  "hg-upi-lines": {
    text: "Payment ho gaya!\n₹5,280 Pallavi Tamhane ko diye\n2 Feb, 6:51 pm\nCanara Bank a/c 8748\nUPI ID pallavitamhanetest9641@ybl",
    direction: "debit",
    says: ["diye"],
    amount: ["5,280", 528000],
    account: ["8748"],
    counterparty: ["Pallavi Tamhane", "pallavitamhanetest9641@ybl"],
  },
  "hg-upi-received": {
    text: "Rekha Dhanuka ne aapko ₹2,830 bheje hain. Paisa aapke UCO Bank khate (..9918) mein aa chuka hai. 25 Apr 2026 | UPI 611500243968",
    direction: "credit",
    says: ["bheje hain"],
    amount: ["2,830", 283000],
    account: ["9918"],
    counterparty: ["Rekha Dhanuka"],
  },
  "hg-credit-plain": {
    text: "Priya grahak, 28/01/2026 ko aapke khata sankhya XXXX8734 mein parveensiddiqatest0679@okhdfcbank se UPI dwara Rs 69,750.00 jama hue. Kul shesh Rs 1,05,390.50. Punjab & Sind Bank",
    direction: "credit",
    says: ["jama"],
    amount: ["69,750.00", 6975000],
    account: ["8734"],
    counterparty: ["parveensiddiqatest0679@okhdfcbank"],
  },
  "hg-credit-card": {
    text: "FLIPKART par Rs 10,194.00 kharch kiye gaye, IndusInd Bank Credit Card xx9288 se, 27-May-26 10:10. Bachi hui limit Rs 1,30,005.51. Aap nahi the? Card abhi block karein: 1800 000 0000",
    direction: "debit",
    says: ["kharch"],
    amount: ["10,194.00", 1019400],
    account: ["9288"],
    counterparty: ["FLIPKART"],
  },
  "hg-atm": {
    text: "ATM se Rs 500 nikale gaye, Vaishali Nagar, 22/02 22:03. A/c x9715 mein ab Rs 26,097.08 bache hain. Agar cash nahi mila to branch mein shikayat likhwayein. Bandhan Bank",
    direction: "debit",
    says: ["nikale gaye"],
    amount: ["500", 50000],
    account: ["9715"],
    counterparty: [],
  },
  "hg-autopay-done": {
    text: "Sony LIV ka AutoPay successful. 23 Feb ko Rs 499 kat gaye, BOI a/c 4444 se. Agli baar nahi chahiye to UPI app se mandate band kar dein.",
    direction: "debit",
    says: ["kat gaye"],
    amount: ["499", 49900],
    account: ["4444"],
    counterparty: ["Sony LIV"],
  },
  "hg-refund": {
    text: "Aapka Flipkart wala refund aa gaya hai: Rs.17,084 a/c no. ending 3497 mein 18-11-2026 ko credit kar diye gaye. Dhanyavaad, South Indian Bank",
    direction: "credit",
    says: ["credit"],
    amount: ["17,084", 1708400],
    account: ["3497"],
    counterparty: ["Flipkart"],
  },
  "hg-bill-paid": {
    text: "Bill bhar diya gaya! Torrent Power, consumer no 663989249, Rs 2,065. Paise 09.03.2026 ko Bandhan Bank a/c X744 se debit hue. Receipt SLH0711857",
    direction: "debit",
    says: ["debit"],
    amount: ["2,065", 206500],
    account: ["744"],
    counterparty: ["Torrent Power"],
  },
  "hg-neft-out": {
    text: "NEFT request safal. FARIDA CONTRACTOR ke khate mein Rs 74,550.00 bhej diye gaye hain, pahunchne mein 2 ghante tak lag sakte hain. UTR N05526963236889 dt 24-02-26. SIB",
    direction: "debit",
    says: ["bhej diye gaye"],
    amount: ["74,550.00", 7455000],
    account: [],
    counterparty: ["FARIDA CONTRACTOR"],
  },
  "hg-salary": {
    text: "Salary aa gayi! Ujjwal Packaging LLP se INR 65,331.00 aapke HDFC Bank salary account 1203 mein jama ho gaye. 29 May, 18:11",
    direction: "credit",
    says: ["jama ho gaye"],
    amount: ["65,331.00", 6533100],
    account: ["1203"],
    counterparty: ["Ujjwal Packaging LLP"],
  },
  "hi-upi-sent": {
    text: "आपके खाते XX5925 से 14-04-2026 को रु.2,925.00 काटे गए। यूपीआई से भुगतान: BigBasket। संदर्भ संख्या 610487776944। यदि यह लेनदेन आपने नहीं किया है तो तुरंत 1800 000 0000 पर फोन करें। आईसीआईसीआई बैंक",
    direction: "debit",
    says: ["काटे गए"],
    amount: ["2,925.00", 292500],
    account: ["5925"],
    counterparty: ["BigBasket"],
  },
  "hi-upi-received": {
    text: "शालिनी बर्वे ने आपको यूपीआई से ₹6,210 भेजे हैं। राशि आपके कर्नाटक बैंक खाते 0522 में 26 जून को 22:23 बजे जमा हुई। Ref 617769516867",
    direction: "credit",
    says: ["भेजे हैं"],
    amount: ["6,210", 621000],
    account: ["0522"],
    counterparty: ["शालिनी बर्वे"],
  },
  "hi-atm": {
    text: "एटीएम से ₹7,000 की निकासी हुई।\nस्थान: वैशाली नगर\nखाता: XXXX4255\nसमय: 04/11/26 14:52\nशेष: ₹3,025.30\nबैंक ऑफ महाराष्ट्र",
    direction: "debit",
    says: ["निकासी"],
    amount: ["7,000", 700000],
    account: ["4255"],
    counterparty: [],
  },
  "hi-debit-card": {
    text: "डीसीबी बैंक: आनंद मेडिकल एंड जनरल पर डेबिट कार्ड (अंतिम चार अंक 9425) से रु. 491.07 की खरीदारी की गई, दिनांक 13.03.2026। कार्ड आपके पास नहीं है तो इसे तुरंत ब्लॉक कराएँ।",
    direction: "debit",
    says: ["खरीदारी"],
    amount: ["491.07", 49107],
    account: ["9425"],
    counterparty: ["आनंद मेडिकल एंड जनरल", "Anand Medical and General"],
  },
  "hi-cash-deposit": {
    text: "प्रिय ग्राहक, अड्यार शाखा में आपके बचत खाते ३२६० में २७-०२-२०२६ को ₹७,००० नकद जमा किए गए। उपलब्ध शेष ₹१०,९२५.१६ है। धन्यवाद, साउथ इंडियन बैंक",
    direction: "credit",
    says: ["जमा"],
    amount: ["७,०००", 700000],
    account: ["3260"],
    counterparty: [],
  },
  "hi-bill-autopay": {
    text: "ऑटोपे सफल: बेसकॉम का ₹309 का बिल आपके बैंक ऑफ महाराष्ट्र खाते (8112) से चुका दिया गया है। तारीख 18 मार्च 2026। मैंडेट KRJ2579498",
    direction: "debit",
    says: ["चुका दिया गया"],
    amount: ["309", 30900],
    account: ["8112"],
    counterparty: ["बेसकॉम", "BESCOM"],
  },
  "en-otp-card": {
    text: "982399 is the OTP for your purchase of Rs 12,253.00 at New Bharat Electricals, card xx5422. It works for 5 min. Nobody from Punjab National Bank will ever ask you for it.",
    direction: "none",
  },
  "en-otp-transfer": {
    text: "OTP 848739\nTo add payee Imtiyaz Qazi and send INR 4,100.00 from A/c ..1369.\nGenerated 01/08/26 13:36. Keep it to yourself.\nCanara Bank NetBanking",
    direction: "none",
  },
  "en-declined-card": {
    text: "INDIAN OIL INR 5136.22 DECLINED on UCO Bank card 9679, 10-11-26 09:09. Reason: insufficient funds. Your account was not charged.",
    direction: "none",
  },
  "en-reversal-pending": {
    text: "We couldn't complete your UPI payment of Rs.155 to Zomato. In case A/c XX8743 shows a debit, it will be reversed by 04 Apr. No need to raise a complaint before that. Ref 609244320898 Bank of India",
    direction: "none",
  },
  "en-upcoming-autopay": {
    text: "Rs 249.00 will be debited from KBL A/c 7014 on 22/12/2026 for JioHotstar (UMN JRN3020613). To stop it, act at least a day earlier in the app where you set it up.",
    direction: "none",
  },
  "en-collect": {
    text: "Collect request: newbharatelectricalstest9114@exampleupi wants INR 13,384.00 from you. Approve with your UPI PIN only if you expected this. Lapses 13 Oct, 8:02 PM. State Bank of India",
    direction: "none",
  },
  "en-limit-offer": {
    text: "Credit limit on your Union Bank of India Card ending 6095 can go up from Rs 1,90,000 to Rs 2,05,000. It stays as it is unless you agree. To accept, send YES to 5539467023 by 26 Feb 2026.",
    direction: "none",
  },
  "en-card-bill": {
    text: "Mahabank CC 3041 stmt dt 19/09/26. Total due: 30,914.06. Min due: 1,546.00. Pay by: 02/10/26. Kindly ignore if already paid.",
    direction: "none",
  },
  "en-offer": {
    text: "Shopping at Myntra this week? Spend Rs 2,000 or more on your Karnataka Bank Debit Card before 29 Oct and get 10% cashback, credited in 60 days. T&C apply.",
    direction: "none",
  },
  "en-fraud-warning": {
    text: "Got a call that Rs 72,900 was credited to you by mistake and must be sent back? It is likely a fraud. Look at your balance in your own app, not at the SMS they sent. Report: 1800 000 0000. In public interest, from your bank",
    direction: "none",
  },
  "en-fake-credit": {
    text: "Your a/c is credited by Rs.6500.00 from LALITA MEHER on 05-03-26. Sir this is sent wrongly to your number pls return it on lalitamehertest6294@examplebank urgent, mother is in hospital",
    direction: "none",
  },
  "hg-otp": {
    text: "Uber ko Rs 2,055.90 dene ke liye aapka OTP hai 956735. 10 minute tak valid. Yeh kisi ko na batayein, bank wale bhi nahi maangte. - Federal Bank",
    direction: "none",
  },
  "hg-declined-upi": {
    text: "Payment fail! DMart ko ₹1,568.50 nahi gaye kyunki UPI PIN galat tha. IOB a/c 0809 se koi paisa nahi kata. 10:40, 09 Jan",
    direction: "none",
  },
  "hg-upcoming-emi": {
    text: "Yaad rahe: 21-05-2026 ko Rs 18,955.00 ki EMI (Muthoot Finance) a/c XX7300 se kategi. Khate mein paisa rakhein, warna bounce charge lagega. Karnataka Bank",
    direction: "none",
  },
  "hg-collect": {
    text: "Tata Power (tatapowertest6540@exampleupi) ne UPI par aapse Rs.1,056 maange hain. Dena hai to Union Bank app mein PIN daalein, nahi to Decline karein. 13/02 3:30 pm",
    direction: "none",
  },
  "hg-utility-bill": {
    text: "Torrent Power ka naya bill aa gaya: Rs 1,427, last date 22 Dec. Late fee se bachne ke liye Bank of India app se time par bhar dein. Consumer no 048051401",
    direction: "none",
  },
  "hg-fake-cashback": {
    text: "Mubarak ho! Aapke khate mein Rs 9,450 ka cashback credit hua hai. Paisa lene ke liye link kholkar apna UPI PIN daalein: https://account-check.example/93660 Offer sirf aaj tak",
    direction: "none",
  },
  "hi-reversal-pending": {
    text: "डेकाथलॉन को ₹5,799 का यूपीआई भुगतान पूरा नहीं हो सका। अगर खाते XX0892 से पैसे कट गए हैं तो 25 मई तक अपने आप वापस आ जाएँगे। संदर्भ 614176674058 - इंडियन ओवरसीज बैंक",
    direction: "none",
  },
  "hi-atm-limit": {
    text: "सूचना: आपके कर्नाटक बैंक डेबिट कार्ड 1012 से एटीएम पर एक दिन में अब अधिकतम रु.40,000 निकाले जा सकते हैं। यह सीमा 10/09/2026 से लागू है और इसे ऐप में बदला जा सकता है।",
    direction: "none",
  },
  "hi-fraud-warning": {
    text: 'सावधान रहें! "आपके खाते में ₹54,450 आए हैं, लेने के लिए पिन डालें" जैसे संदेश ठगी के लिए भेजे जाते हैं। पैसे पाने के लिए यूपीआई पिन कभी नहीं डालना होता। ऐसा संदेश मिले तो 1800 000 0000 पर बताएँ। जनहित में जारी',
    direction: "none",
  },
  "en-upi-party-credited": {
    text: "Dear Customer, UPI txn on 29-May-26: your A/c X3705 is debited for Rs.2,776.73 and PVR INOX is credited. Ref No 614942903579. Not you? Call 1800 000 0000. -Indian Overseas Bank",
    direction: "debit",
    says: ["debited"],
    amount: ["2,776.73", 277673],
    account: ["3705"],
    counterparty: ["PVR INOX"],
  },
  "en-upi-trf-vpa": {
    text: "Rs.429.50 debited on 08-Oct-26 14:08 from A/c XX5112, trf to VPA shreeganeshkiranatest8135@okaxis (SHREE GANESH KIRANA). Avl Bal Rs.46,851.92. UPI Ref No 628117471919. Not you? Call 1800 000 0000 -HDFC Bank",
    direction: "debit",
    says: ["debited"],
    amount: ["429.50", 42950],
    account: ["5112"],
    counterparty: ["shreeganeshkiranatest8135@okaxis", "SHREE GANESH KIRANA"],
  },
  "en-upi-credit-vpa": {
    text: "Dear Customer, your A/c X9256 was credited on 21-Jul-26 with INR 2,750.00 from SHALINI BARVE (VPA sbarvetest1305@ybl). UPI Ref No 620213559371. -UCO Bank",
    direction: "credit",
    says: ["credited"],
    amount: ["2,750.00", 275000],
    account: ["9256"],
    counterparty: ["SHALINI BARVE", "sbarvetest1305@ybl"],
  },
  "en-card-spent-limit": {
    text: "INR 11,886.00 spent on 22-Feb-26 at CROMA using your Punjab National Bank Credit Card XX4975. Avl Lmt: INR 2,12,395.40. Not you? Call 1800 000 0000",
    direction: "debit",
    says: ["spent"],
    amount: ["11,886.00", 1188600],
    account: ["4975"],
    counterparty: ["CROMA"],
  },
  "en-card-bill-received": {
    text: "Dear Customer, your payment of Rs.2,742.21 for ICICI Bank Credit Card ending 1864 was received on 25-Nov-26. Avl Lmt is now Rs.1,72,124.30. Thank you.",
    direction: "credit",
    says: ["received"],
    amount: ["2,742.21", 274221],
    account: ["1864"],
    counterparty: [],
  },
  "en-neft-credit-info": {
    text: "Dear Customer, INR 1,51,577.00 credited in your A/c XX7988 on 23-Mar-26. Info: NEFT-N08226391798283-BLUEPEAK LOGISTICS. Avl Bal INR 1,54,031.22. -Bandhan Bank",
    direction: "credit",
    says: ["credited"],
    amount: ["1,51,577.00", 15157700],
    account: ["7988"],
    counterparty: ["BLUEPEAK LOGISTICS"],
  },
  "en-charge-taken": {
    text: "Dear Customer, SMS alert charges of Rs.29.50 (incl. GST) for the last quarter have been debited from A/c X7771 on 06-Oct-26. Your Avl Bal is Rs.2,706.86. -DCB Bank",
    direction: "debit",
    says: ["debited"],
    amount: ["29.50", 2950],
    account: ["7771"],
    counterparty: [],
  },
  "en-standing-instruction": {
    text: "Dear Customer, your Standing Instruction No 71264889 was executed on 03-Mar-26. Rs.33,000.00 debited from A/c XX1503 and trf to FARIDA CONTRACTOR. Avl Bal Rs.7,567.60. -Union Bank of India",
    direction: "debit",
    says: ["debited"],
    amount: ["33,000.00", 3300000],
    account: ["1503"],
    counterparty: ["FARIDA CONTRACTOR"],
  },
  "hg-upi-payment-debit": {
    text: "Dear Customer, GREEN CHILLI RESTAURANT ko UPI payment ke liye aapke A/c X5005 se Rs.806.00 debit hue hain. Date 01-Feb-26, Ref No 603216525241. Avl Bal Rs.58,067.18. -Bandhan Bank",
    direction: "debit",
    says: ["debit hue"],
    amount: ["806.00", 80600],
    account: ["5005"],
    counterparty: ["GREEN CHILLI RESTAURANT"],
  },
  "hg-upi-credit-mile": {
    text: "Dear Customer, aapko UPI se Rs.2,430.00 mile hain. Bhejne wale: Shalini Barve (VPA sbarvetest8616@oksbi), 16-May-26 16:23. Paise aapke A/c XX0076 mein credit ho gaye hain. Avl Bal Rs.35,579.57. -HDFC Bank",
    direction: "credit",
    says: ["mile hain", "credit ho gaye"],
    amount: ["2,430.00", 243000],
    account: ["0076"],
    counterparty: ["Shalini Barve", "sbarvetest8616@oksbi"],
  },
  "en-balance-only": {
    text: "Dear Customer, your A/c X3000: Avl Bal INR 67,050.22 as on 07-Jul-26, 16:38. Cheques in clearing are not included. -DCB Bank",
    direction: "none",
  },
  "en-min-balance-notice": {
    text: "Dear Customer, the balance in your A/c XX6029 is below the required minimum of Rs.2,000.00. Please add funds by 26-Aug-26, else Rs.177.00 (incl. GST) will be debited as min balance charges. Avl Bal Rs.898.49. -Axis Bank",
    direction: "none",
  },
};

test("every family has an answer written separately", () => {
  expect(DEV_FAMILIES.map(({ id }) => id).sort()).toEqual(Object.keys(ANSWERS).sort());
});

test.each(build(DEV_FAMILIES, DEV_SEED).filter(({ id }) => id.endsWith("-1")))(
  "$id is labelled as a reader reads it",
  ({ family, text, gold }) => {
    const answer = ANSWERS[family];
    if (answer === undefined) throw new Error(`no answer for ${family}`);
    expect(text).toBe(answer.text.normalize("NFC"));
    expect(gold.direction).toBe(answer.direction);
    if (answer.direction === "none") {
      expect([gold.amountPaise, gold.accountTail, gold.counterparty]).toEqual([null, [], []]);
      expect(gold.spans).toEqual({});
      return;
    }
    const marked = (field: keyof typeof gold.spans) => [
      ...new Set((gold.spans[field] ?? []).map(({ start, end }) => text.slice(start, end))),
    ];
    const [written, paise] = answer.amount;
    expect(marked("direction")).toEqual(answer.says);
    expect(marked("amountPaise")).toEqual([written]);
    expect(gold.amountPaise).toBe(paise);
    expect(toPaise(written)).toBe(paise);
    expect(gold.accountTail).toEqual(answer.account);
    expect(gold.counterparty).toEqual(answer.counterparty);
    expect(marked("counterparty")).toEqual(
      answer.counterparty.filter((name) => text.includes(name)),
    );
  },
);
