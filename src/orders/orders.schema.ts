import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema()
export class Order {
  @Prop() userId: number;
  @Prop() username: string;
  @Prop() items: string;
  @Prop() total: number;
  @Prop() phone: string;
  @Prop() status: string;
}

export const OrderSchema = SchemaFactory.createForClass(Order);
