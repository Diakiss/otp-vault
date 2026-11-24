/**
 * Types nominaux (ADR-0007). Une valeur de type `Brand<T, 'Nom'>` ne s'obtient que par conversion explicite,
 * réservée à la fonction qui la valide : un objet construit à la main, qui contournerait la validation,
 * ne compile pas.
 */
declare const brand: unique symbol;

export type Brand<T, Name extends string> = T & { readonly [brand]: Name };
