import { ProductionTemplateService } from './template.service';
import { ProductionOrderService } from './production.service';

const productionTemplateService = new ProductionTemplateService();
const productionOrderService = new ProductionOrderService();

export { productionTemplateService, productionOrderService };
