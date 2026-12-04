import { CustomerService } from './customer.service';
import { QuotationService } from './quotation.service';

const customerService = new CustomerService();
const quotationService = new QuotationService();

export { customerService, quotationService };
