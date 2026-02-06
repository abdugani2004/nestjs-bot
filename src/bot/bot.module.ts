import { Module } from '@nestjs/common';
import { BotService } from './bot.service';
import { ProductsModule } from '../products/products.module';
import { OrdersModule } from '../orders/orders.module';

@Module({
  imports: [ProductsModule, OrdersModule],
  providers: [BotService],
})
export class BotModule {}
