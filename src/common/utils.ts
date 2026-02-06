
export function getCartTotal(cart: { price: number; quantity: number }[]) {
  return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
}


export function isCartEmpty(cart: any[]) {
  return !cart || cart.length === 0;
}
