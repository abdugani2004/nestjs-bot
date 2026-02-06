import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

@Schema({ timestamps: true })
export class Product extends Document {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, min: 0 })
  price: number;

  @Prop({ required: true, lowercase: true, trim: true })
  category: string;

  @Prop({ default: '' })
  description?: string;

  @Prop({ default: '' })
  image?: string;

  @Prop({ default: true })
  isAvailable?: boolean;

  @Prop({ default: 0 })
  stock?: number;
}

export const ProductSchema = SchemaFactory.createForClass(Product);