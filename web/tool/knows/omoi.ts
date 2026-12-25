/** Its readme: only the sender of a bank that it knows may record a payment. */
import { canBook, classifySender } from "../../../src/tools/vendor/omoi-sms-parser.js";

export const knows = (sender: string): boolean => canBook(classifySender(sender));
