import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Order } from './orders.schema';

@Injectable()
export class OrdersService {
  constructor(@InjectModel(Order.name) private orderModel: Model<Order>) {}

  async createOrder(userId: number, username: string, items: string[], total: number, phone: string) {
    return this.orderModel.create({
      userId,
      username,
      items: items.join(', '),
      total,
      phone,
      status: 'pending',
    });
  }

  async updateStatus(orderId: string, status: string) {
    return this.orderModel.findByIdAndUpdate(orderId, { status });
  }

  async getAllOrders() {
    return this.orderModel.find();
  }
}
