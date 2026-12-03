import { ExperienceService } from './experience.service';
import { ProcessCategoryService } from './category.service';
import { ProcessService } from './process.service';

const processCategoryService = new ProcessCategoryService();
const processService = new ProcessService();
const experienceService = new ExperienceService();

export { processCategoryService, processService, experienceService };
