import { TodoService } from './todo.service';
import { TodoTypeService } from './type.service';
import { RecurringTodoService } from './recurring.service';

const todoService = new TodoService();
const todoTypeService = new TodoTypeService();
const recurringTodoService = new RecurringTodoService();

export { todoService, todoTypeService, recurringTodoService };
