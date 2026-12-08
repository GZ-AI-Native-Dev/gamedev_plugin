# Play flow

## Screens and states

The campaign opens at the ford, pauses over the same live composition and offers retry at the last safe checkpoint.

## First minute script

Look for the rocking ferry, drag its berth to the lee bank, watch cargo cross and use the revealed council route.

## HUD spec

A tide ruler sits beside the shore. Grain and debt are stamped along the edge of the map.

## Action catalogue

Drag the berth by its cleat. Shoals show invalid placement visibly and return the berth to its original bank.

## Feel spec

The cleat moves on contact, the wake displays during crossing and a reduced motion beacon announces arrival.

## Accessibility

Focus follows visible dock order. A patterned flag replaces the rising warning tone and has a distinct contrast.

## DOM contract

The dock hotspot shares one reducer with the hooked action exposed by the deterministic step interface.
